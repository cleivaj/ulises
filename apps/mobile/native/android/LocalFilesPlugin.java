package com.ulises.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.os.storage.StorageManager;
import android.os.storage.StorageVolume;
import android.provider.DocumentsContract;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import androidx.core.app.ActivityCompat;
import androidx.core.content.FileProvider;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Gestor de ficheiros locais com acesso total ("All files access").
 *
 * Usa MANAGE_EXTERNAL_STORAGE (Android 11+) para listar automaticamente o
 * armazenamento interno e cartões SD, sem pedir pastas via SAF. As operações
 * são feitas em java.io.File e os uploads/downloads em streaming.
 */
@CapacitorPlugin(name = "LocalFiles")
public class LocalFilesPlugin extends Plugin {

    private static final int BUFFER_SIZE = 64 * 1024;
    private static final int LEGACY_PERMISSION_REQUEST = 55123;

    private static boolean isFileUri(String uriString) {
        return uriString != null && (uriString.startsWith("file://") || uriString.startsWith("/"));
    }

    private static File fileFromUri(String uriString) {
        if (uriString == null) return null;
        if (uriString.startsWith("file://")) {
            Uri uri = Uri.parse(uriString);
            String path = uri.getPath();
            return path != null ? new File(path) : null;
        }
        if (uriString.startsWith("/")) return new File(uriString);
        return null;
    }

    private static void runAsync(Runnable task) {
        new Thread(task, "UlisesLocalFiles").start();
    }

    private static String safeFileName(File file) {
        String name = file.getName();
        return name == null || name.isEmpty() ? file.getAbsolutePath() : name;
    }

    private static String mimeTypeFor(File file) {
        if (file.isDirectory()) return "vnd.android.document/directory";
        String name = file.getName();
        int dot = name.lastIndexOf('.');
        if (dot >= 0 && dot < name.length() - 1) {
            String ext = name.substring(dot + 1).toLowerCase(Locale.ROOT);
            String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (type != null) return type;
        }
        return "application/octet-stream";
    }

    private static JSObject fileToJS(File file) {
        JSObject obj = new JSObject();
        obj.put("uri", Uri.fromFile(file).toString());
        obj.put("name", safeFileName(file));
        boolean isDir = file.isDirectory();
        obj.put("isDirectory", isDir);
        obj.put("size", isDir ? 0L : Math.max(0L, file.length()));
        obj.put("lastModified", Math.max(0L, file.lastModified()));
        obj.put("mimeType", mimeTypeFor(file));
        return obj;
    }

    private boolean hasAllFilesAccess() {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return Environment.isExternalStorageManager();
        }
        return (
            context.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) ==
                PackageManager.PERMISSION_GRANTED &&
            context.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) ==
                PackageManager.PERMISSION_GRANTED
        );
    }

    @PluginMethod
    public void getAllFilesAccess(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasAllFilesAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void requestAllFilesAccess(PluginCall call) {
        getBridge()
            .executeOnMainThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        Intent intent = new Intent(
                            Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                            Uri.parse("package:" + getContext().getPackageName())
                        );
                        try {
                            getActivity().startActivity(intent);
                        } catch (ActivityNotFoundException e) {
                            getActivity()
                                .startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
                        }
                    } else {
                        ActivityCompat.requestPermissions(
                            getActivity(),
                            new String[] {
                                Manifest.permission.READ_EXTERNAL_STORAGE,
                                Manifest.permission.WRITE_EXTERNAL_STORAGE,
                            },
                            LEGACY_PERMISSION_REQUEST
                        );
                    }
                    JSObject result = new JSObject();
                    result.put("granted", hasAllFilesAccess());
                    call.resolve(result);
                } catch (Exception e) {
                    call.reject("Could not open file access settings: " + e.getMessage());
                }
            });
    }

    @PluginMethod
    public void listRoots(PluginCall call) {
        runAsync(() -> {
            try {
                List<JSObject> roots = new ArrayList<>();
                if (!hasAllFilesAccess()) {
                    JSArray empty = new JSArray();
                    JSObject result = new JSObject();
                    result.put("roots", empty);
                    call.resolve(result);
                    return;
                }

                StorageManager storageManager =
                    (StorageManager) getContext().getSystemService(Context.STORAGE_SERVICE);
                if (storageManager != null) {
                    for (StorageVolume volume : storageManager.getStorageVolumes()) {
                        if (!Environment.MEDIA_MOUNTED.equals(volume.getState())) continue;
                        File dir = null;
                        if (volume.isPrimary()) {
                            dir = Environment.getExternalStorageDirectory();
                        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            dir = volume.getDirectory();
                        }
                        if (dir == null) {
                            String uuid = volume.getUuid();
                            if (uuid != null) dir = new File("/storage/" + uuid);
                        }
                        if (dir == null || !dir.exists() || !dir.isDirectory()) continue;
                        JSObject root = new JSObject();
                        root.put("uri", Uri.fromFile(dir).toString());
                        String label = volume.isPrimary()
                            ? "Internal storage"
                            : volume.getDescription(getContext());
                        root.put("name", label != null && !label.trim().isEmpty() ? label : "Storage");
                        roots.add(root);
                    }
                }
                if (roots.isEmpty()) {
                    File primary = Environment.getExternalStorageDirectory();
                    if (primary.exists()) {
                        JSObject root = new JSObject();
                        root.put("uri", Uri.fromFile(primary).toString());
                        root.put("name", "Internal storage");
                        roots.add(root);
                    }
                }
                JSArray array = new JSArray();
                for (JSObject root : roots) array.put(root);
                JSObject result = new JSObject();
                result.put("roots", array);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Could not list storage: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void list(PluginCall call) {
        String uriString = call.getString("uri");
        if (uriString == null) {
            call.reject("uri is required");
            return;
        }
        runAsync(() -> {
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File dir = fileFromUri(uriString);
                if (dir == null || !dir.exists()) {
                    call.reject("This folder is no longer available");
                    return;
                }
                if (!dir.isDirectory()) {
                    call.reject("Not a folder");
                    return;
                }
                File[] children = dir.listFiles();
                if (children == null) {
                    call.reject("Could not read this folder");
                    return;
                }
                List<File> sorted = new ArrayList<>(Arrays.asList(children));
                sorted.sort((a, b) -> {
                    if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
                    return safeFileName(a).compareToIgnoreCase(safeFileName(b));
                });
                JSArray entries = new JSArray();
                for (File child : sorted) {
                    if (!child.exists()) continue;
                    entries.put(fileToJS(child));
                }
                JSObject result = new JSObject();
                result.put("entries", entries);
                call.resolve(result);
            } catch (SecurityException e) {
                call.reject("File access was denied");
            } catch (Exception e) {
                call.reject("Could not read folder: " + e.getMessage());
            }
        });
    }

    private static boolean validName(String name) {
        return (
            name != null &&
            !name.trim().isEmpty() &&
            !name.contains("/") &&
            !name.contains("\\") &&
            !name.equals(".") &&
            !name.equals("..")
        );
    }

    @PluginMethod
    public void createFolder(PluginCall call) {
        String parentUri = call.getString("parentUri");
        String name = call.getString("name");
        if (parentUri == null || !validName(name)) {
            call.reject("parentUri and a valid name are required");
            return;
        }
        String trimmed = name.trim();
        runAsync(() -> {
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File parent = fileFromUri(parentUri);
                if (parent == null || !parent.exists() || !parent.isDirectory()) {
                    call.reject("Parent folder is not available");
                    return;
                }
                File target = new File(parent, trimmed);
                if (target.exists()) {
                    call.reject("An item with that name already exists");
                    return;
                }
                if (!target.mkdirs()) {
                    call.reject("Could not create folder");
                    return;
                }
                call.resolve(fileToJS(target));
            } catch (Exception e) {
                call.reject("Could not create folder: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void rename(PluginCall call) {
        String uriString = call.getString("uri");
        String newName = call.getString("newName");
        if (uriString == null || !validName(newName)) {
            call.reject("uri and a valid newName are required");
            return;
        }
        String trimmed = newName.trim();
        runAsync(() -> {
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File source = fileFromUri(uriString);
                if (source == null || !source.exists()) {
                    call.reject("Item is no longer available");
                    return;
                }
                File parent = source.getParentFile();
                if (parent == null) {
                    call.reject("Cannot rename this item");
                    return;
                }
                File target = new File(parent, trimmed);
                if (target.exists() && !target.getCanonicalPath().equals(source.getCanonicalPath())) {
                    call.reject("An item with that name already exists");
                    return;
                }
                if (!source.renameTo(target)) {
                    call.reject("Could not rename this item");
                    return;
                }
                call.resolve(fileToJS(target));
            } catch (Exception e) {
                call.reject("Could not rename: " + e.getMessage());
            }
        });
    }

    private static boolean deleteRecursive(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    if (!deleteRecursive(child)) return false;
                }
            }
        }
        return file.delete();
    }

    @PluginMethod
    public void delete(PluginCall call) {
        String uriString = call.getString("uri");
        if (uriString == null) {
            call.reject("uri is required");
            return;
        }
        runAsync(() -> {
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File file = fileFromUri(uriString);
                if (file == null || !file.exists()) {
                    call.resolve();
                    return;
                }
                if (!deleteRecursive(file)) {
                    call.reject("Could not delete this item");
                    return;
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not delete: " + e.getMessage());
            }
        });
    }

    private static void skipFully(InputStream in, long bytes) throws IOException {
        long remaining = bytes;
        byte[] discard = new byte[BUFFER_SIZE];
        while (remaining > 0) {
            int read = in.read(discard, 0, (int) Math.min(discard.length, remaining));
            if (read < 0) throw new IOException("Unexpected end of local file");
            remaining -= read;
        }
    }

    private static String readErrorBody(HttpURLConnection conn) {
        try (InputStream in = conn.getErrorStream()) {
            if (in == null) return "";
            byte[] data = new byte[512];
            int read = in.read(data);
            return read > 0 ? new String(data, 0, read, StandardCharsets.UTF_8).trim() : "";
        } catch (Exception e) {
            return "";
        }
    }

    /**
     * Envia um intervalo [offset, offset+length) de um ficheiro local para o
     * URL pré-assinado do storage (PUT), em streaming. length < 0 = até EOF.
     */
    private static long getLongArg(PluginCall call, String name, long defaultValue) {
        JSObject data = call.getData();
        Object value = data != null ? data.opt(name) : null;
        if (value instanceof Number) return ((Number) value).longValue();
        if (value instanceof String) {
            try {
                return Long.parseLong((String) value);
            } catch (NumberFormatException ignored) {}
        }
        return defaultValue;
    }

    @PluginMethod
    public void uploadToUrl(PluginCall call) {
        String uriString = call.getString("uri");
        String urlString = call.getString("url");
        JSObject headers = call.getObject("headers");
        if (uriString == null || urlString == null) {
            call.reject("uri and url are required");
            return;
        }
        long offset = Math.max(0L, getLongArg(call, "offset", 0L));
        long length = getLongArg(call, "length", -1L);

        runAsync(() -> {
            HttpURLConnection conn = null;
            try {
                File local = fileFromUri(uriString);
                if (local == null || !local.isFile()) {
                    throw new IOException("Local file not found");
                }
                URL url = new URL(urlString);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("PUT");
                conn.setDoOutput(true);
                conn.setConnectTimeout(30_000);
                conn.setReadTimeout(180_000);
                conn.setRequestProperty("User-Agent", "Ulises-Android");
                if (headers != null) {
                    java.util.Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        if (key == null || key.equalsIgnoreCase("Content-Length")) continue;
                        String value = headers.optString(key, null);
                        if (value != null) conn.setRequestProperty(key, value);
                    }
                }
                if (length >= 0) {
                    // R2/S3 recusa PUT sem Content-Length (HTTP 411). O modo
                    // fixed-length do HttpURLConnection define-o; reforçamos o header.
                    conn.setRequestProperty("Content-Length", Long.toString(length));
                    conn.setFixedLengthStreamingMode(length);
                } else {
                    conn.setChunkedStreamingMode(BUFFER_SIZE);
                }

                try (InputStream in = new FileInputStream(local)) {
                    skipFully(in, offset);
                    try (OutputStream out = conn.getOutputStream()) {
                        byte[] buffer = new byte[BUFFER_SIZE];
                        long remaining = length;
                        while (remaining != 0) {
                            int toRead = buffer.length;
                            if (remaining > 0 && remaining < toRead) toRead = (int) remaining;
                            int read = in.read(buffer, 0, toRead);
                            if (read < 0) {
                                if (remaining > 0) {
                                    throw new IOException("Local file ended before expected length");
                                }
                                break;
                            }
                            out.write(buffer, 0, read);
                            if (remaining > 0) remaining -= read;
                        }
                        out.flush();
                    }
                }
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    String body = readErrorBody(conn);
                    call.reject(
                        "Storage rejected the upload (HTTP " +
                        status +
                        ")" +
                        (body.isEmpty() ? "" : ": " + body)
                    );
                    return;
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("Upload failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private static File uniqueFile(File parent, String desired) {
        String safe = desired.replace('/', '_').replace('\\', '_');
        File candidate = new File(parent, safe);
        if (!candidate.exists()) return candidate;
        int dot = safe.lastIndexOf('.');
        String base = dot > 0 ? safe.substring(0, dot) : safe;
        String ext = dot > 0 ? safe.substring(dot) : "";
        for (int i = 1; i < 1000; i++) {
            candidate = new File(parent, base + " (" + i + ")" + ext);
            if (!candidate.exists()) return candidate;
        }
        return new File(parent, base + " (" + System.currentTimeMillis() + ")" + ext);
    }

    private static void streamUrlToFile(String urlString, JSObject headers, File destination)
        throws IOException {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlString);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(30_000);
            conn.setReadTimeout(180_000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", "Ulises-Android");
            if (headers != null) {
                java.util.Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    String value = headers.optString(key, null);
                    if (key != null && value != null) conn.setRequestProperty(key, value);
                }
            }
            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                String body = readErrorBody(conn);
                throw new IOException(
                    "Download failed (HTTP " +
                    status +
                    ")" +
                    (body.isEmpty() ? "" : ": " + body)
                );
            }
            try (
                InputStream in = conn.getInputStream();
                OutputStream out = new FileOutputStream(destination)
            ) {
                byte[] buffer = new byte[BUFFER_SIZE];
                int read;
                while ((read = in.read(buffer)) >= 0) out.write(buffer, 0, read);
                out.flush();
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /**
     * Descarrega um URL (ex.: GET pré-assinado do R2) diretamente para um
     * ficheiro novo dentro da pasta local escolhida, em streaming.
     */
    @PluginMethod
    public void downloadToFolder(PluginCall call) {
        String urlString = call.getString("url");
        String parentUri = call.getString("parentUri");
        String name = call.getString("name");
        JSObject headers = call.getObject("headers");
        if (urlString == null || parentUri == null) {
            call.reject("url and parentUri are required");
            return;
        }
        String desiredName =
            name != null && !name.trim().isEmpty() ? name.trim() : "download";

        runAsync(() -> {
            File created = null;
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File parent = fileFromUri(parentUri);
                if (parent == null || !parent.exists() || !parent.isDirectory()) {
                    call.reject("Destination folder is not available");
                    return;
                }
                created = uniqueFile(parent, desiredName);
                if (!created.createNewFile()) {
                    call.reject("Could not create the destination file");
                    return;
                }
                streamUrlToFile(urlString, headers, created);
                call.resolve(fileToJS(created));
            } catch (Exception e) {
                if (created != null) {
                    try {
                        created.delete();
                    } catch (Exception ignored) {}
                }
                call.reject("Could not save file to device: " + e.getMessage());
            }
        });
    }

    private static boolean isSameOrInside(File dir, File candidate) {
        try {
            String dirPath = dir.getCanonicalPath();
            String candidatePath = candidate.getCanonicalPath();
            return (
                candidatePath.equals(dirPath) ||
                candidatePath.startsWith(dirPath + File.separator)
            );
        } catch (IOException e) {
            return false;
        }
    }

    private static boolean copyRecursive(File source, File destination) throws IOException {
        if (source.isDirectory()) {
            if (!destination.exists() && !destination.mkdirs()) return false;
            if (!destination.isDirectory()) return false;
            File[] children = source.listFiles();
            if (children != null) {
                for (File child : children) {
                    if (!copyRecursive(child, new File(destination, child.getName()))) {
                        return false;
                    }
                }
            }
            destination.setLastModified(source.lastModified());
            return true;
        }
        File parent = destination.getParentFile();
        if (parent != null && !parent.exists() && !parent.mkdirs()) return false;
        try (
            InputStream in = new FileInputStream(source);
            OutputStream out = new FileOutputStream(destination)
        ) {
            byte[] buffer = new byte[BUFFER_SIZE];
            int read;
            while ((read = in.read(buffer)) >= 0) out.write(buffer, 0, read);
        }
        destination.setLastModified(source.lastModified());
        return true;
    }

    @PluginMethod
    public void copyEntry(PluginCall call) {
        String uriString = call.getString("uri");
        String destParentUri = call.getString("destParentUri");
        if (uriString == null || destParentUri == null) {
            call.reject("uri and destParentUri are required");
            return;
        }
        runAsync(() -> {
            File target = null;
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File source = fileFromUri(uriString);
                if (source == null || !source.exists()) {
                    call.reject("Item is no longer available");
                    return;
                }
                File parent = fileFromUri(destParentUri);
                if (parent == null || !parent.exists() || !parent.isDirectory()) {
                    call.reject("Destination folder is not available");
                    return;
                }
                if (source.isDirectory() && isSameOrInside(source, parent)) {
                    call.reject("Cannot copy a folder into itself or a subfolder");
                    return;
                }
                target = uniqueFile(parent, safeFileName(source));
                if (!copyRecursive(source, target)) {
                    if (target.exists()) deleteRecursive(target);
                    call.reject("Could not copy this item");
                    return;
                }
                call.resolve(fileToJS(target));
            } catch (Exception e) {
                if (target != null && target.exists()) {
                    try {
                        deleteRecursive(target);
                    } catch (Exception ignored) {}
                }
                call.reject("Could not copy: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void moveEntry(PluginCall call) {
        String uriString = call.getString("uri");
        String destParentUri = call.getString("destParentUri");
        if (uriString == null || destParentUri == null) {
            call.reject("uri and destParentUri are required");
            return;
        }
        runAsync(() -> {
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File source = fileFromUri(uriString);
                if (source == null || !source.exists()) {
                    call.reject("Item is no longer available");
                    return;
                }
                File parent = fileFromUri(destParentUri);
                if (parent == null || !parent.exists() || !parent.isDirectory()) {
                    call.reject("Destination folder is not available");
                    return;
                }
                if (source.isDirectory() && isSameOrInside(source, parent)) {
                    call.reject("Cannot move a folder into itself or a subfolder");
                    return;
                }
                File sourceParent = source.getParentFile();
                if (sourceParent != null && isSameOrInside(sourceParent, parent) && isSameOrInside(parent, sourceParent)) {
                    call.resolve(fileToJS(source));
                    return;
                }
                File target = uniqueFile(parent, safeFileName(source));
                if (source.renameTo(target)) {
                    call.resolve(fileToJS(target));
                    return;
                }
                // Volumes diferentes: copiar e apagar a origem.
                if (!copyRecursive(source, target)) {
                    if (target.exists()) deleteRecursive(target);
                    call.reject("Could not move this item");
                    return;
                }
                if (!deleteRecursive(source)) {
                    call.reject("Copied to destination but could not remove the original");
                    return;
                }
                call.resolve(fileToJS(target));
            } catch (Exception e) {
                call.reject("Could not move: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void shareFiles(PluginCall call) {
        JSArray uris = call.getArray("uris");
        if (uris == null || uris.length() == 0) {
            call.reject("uris are required");
            return;
        }
        runAsync(() -> {
            try {
                ArrayList<Uri> contentUris = new ArrayList<>();
                Set<String> mimeTypes = new HashSet<>();
                for (int i = 0; i < uris.length(); i++) {
                    File file = fileFromUri(uris.getString(i));
                    if (file == null || !file.isFile()) continue;
                    contentUris.add(
                        FileProvider.getUriForFile(
                            getContext(),
                            getContext().getPackageName() + ".fileprovider",
                            file
                        )
                    );
                    mimeTypes.add(mimeTypeFor(file));
                }
                if (contentUris.isEmpty()) {
                    call.reject("Select at least one file to share");
                    return;
                }
                boolean multiple = contentUris.size() > 1;
                Intent intent = new Intent(
                    multiple ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND
                );
                String type = mimeTypes.size() == 1
                    ? mimeTypes.iterator().next()
                    : "*/*";
                intent.setType(type);
                if (multiple) {
                    intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, contentUris);
                } else {
                    intent.putExtra(Intent.EXTRA_STREAM, contentUris.get(0));
                }
                ClipData clip = ClipData.newUri(
                    getContext().getContentResolver(),
                    "Ulises files",
                    contentUris.get(0)
                );
                for (int i = 1; i < contentUris.size(); i++) {
                    clip.addItem(new ClipData.Item(contentUris.get(i)));
                }
                intent.setClipData(clip);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                Intent chooser = Intent.createChooser(intent, "Share with");
                ComponentName[] excluded = new ComponentName[] {
                    new ComponentName(getContext(), MainActivity.class),
                };
                chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, excluded);
                chooser.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION
                );
                getBridge()
                    .executeOnMainThread(() -> {
                        try {
                            getActivity().startActivity(chooser);
                            call.resolve();
                        } catch (Exception e) {
                            call.reject("Could not open share sheet: " + e.getMessage());
                        }
                    });
            } catch (Exception e) {
                call.reject("Could not share: " + e.getMessage());
            }
        });
    }

    private static void addToZip(
        File file,
        String entryName,
        ZipOutputStream zos,
        Set<String> written
    ) throws IOException {
        if (file.isDirectory()) {
            String dirName = entryName.endsWith("/") ? entryName : entryName + "/";
            if (written.add(dirName)) {
                zos.putNextEntry(new ZipEntry(dirName));
                zos.closeEntry();
            }
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    addToZip(child, entryName + "/" + child.getName(), zos, written);
                }
            }
            return;
        }
        String name = entryName;
        if (!written.add(name)) return;
        zos.putNextEntry(new ZipEntry(name));
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[BUFFER_SIZE];
            int read;
            while ((read = in.read(buffer)) >= 0) zos.write(buffer, 0, read);
        }
        zos.closeEntry();
    }

    @PluginMethod
    public void createZip(PluginCall call) {
        JSArray uris = call.getArray("uris");
        String parentUri = call.getString("parentUri");
        String requestedName = call.getString("name");
        if (uris == null || uris.length() == 0 || parentUri == null) {
            call.reject("uris and parentUri are required");
            return;
        }
        String zipName = requestedName != null && !requestedName.trim().isEmpty()
            ? requestedName.trim()
            : "archive.zip";
        if (!zipName.toLowerCase(Locale.ROOT).endsWith(".zip")) zipName += ".zip";
        if (zipName.contains("/") || zipName.contains("\\")) {
            call.reject("Invalid ZIP name");
            return;
        }
        String finalZipName = zipName;
        runAsync(() -> {
            File zipFile = null;
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File parent = fileFromUri(parentUri);
                if (parent == null || !parent.exists() || !parent.isDirectory()) {
                    call.reject("Destination folder is not available");
                    return;
                }
                List<File> sources = new ArrayList<>();
                for (int i = 0; i < uris.length(); i++) {
                    File file = fileFromUri(uris.getString(i));
                    if (file != null && file.exists()) sources.add(file);
                }
                if (sources.isEmpty()) {
                    call.reject("No items selected");
                    return;
                }
                zipFile = uniqueFile(parent, finalZipName);
                try (ZipOutputStream zos = new ZipOutputStream(new FileOutputStream(zipFile))) {
                    Set<String> written = new HashSet<>();
                    for (File source : sources) {
                        addToZip(source, safeFileName(source), zos, written);
                    }
                }
                call.resolve(fileToJS(zipFile));
            } catch (Exception e) {
                if (zipFile != null && zipFile.exists()) {
                    try {
                        zipFile.delete();
                    } catch (Exception ignored) {}
                }
                call.reject("Could not create ZIP: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void extractZip(PluginCall call) {
        String uriString = call.getString("uri");
        String parentUri = call.getString("parentUri");
        if (uriString == null || parentUri == null) {
            call.reject("uri and parentUri are required");
            return;
        }
        runAsync(() -> {
            File destination = null;
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File zipFile = fileFromUri(uriString);
                if (zipFile == null || !zipFile.isFile()) {
                    call.reject("ZIP file not found");
                    return;
                }
                File parent = fileFromUri(parentUri);
                if (parent == null || !parent.exists() || !parent.isDirectory()) {
                    call.reject("Destination folder is not available");
                    return;
                }
                String base = safeFileName(zipFile);
                if (base.toLowerCase(Locale.ROOT).endsWith(".zip")) {
                    base = base.substring(0, base.length() - 4);
                }
                if (base.trim().isEmpty()) base = "archive";
                destination = uniqueFile(parent, base);
                if (!destination.mkdirs()) {
                    call.reject("Could not create destination folder");
                    return;
                }
                int entries = 0;
                long totalBytes = 0;
                try (ZipInputStream zis = new ZipInputStream(new FileInputStream(zipFile))) {
                    ZipEntry entry;
                    while ((entry = zis.getNextEntry()) != null) {
                        entries++;
                        if (entries > 10000) throw new IOException("ZIP has too many entries");
                        String name = entry.getName().replace('\\', '/');
                        File outFile = new File(destination, name);
                        if (!isSameOrInside(destination, outFile)) {
                            throw new IOException("Invalid ZIP entry: " + name);
                        }
                        if (entry.isDirectory()) {
                            if (!outFile.exists() && !outFile.mkdirs()) {
                                throw new IOException("Could not create folder " + name);
                            }
                        } else {
                            File parentDir = outFile.getParentFile();
                            if (parentDir != null && !parentDir.exists() && !parentDir.mkdirs()) {
                                throw new IOException("Could not create folder for " + name);
                            }
                            try (OutputStream out = new FileOutputStream(outFile)) {
                                byte[] buffer = new byte[BUFFER_SIZE];
                                int read;
                                while ((read = zis.read(buffer)) >= 0) {
                                    out.write(buffer, 0, read);
                                    totalBytes += read;
                                    if (totalBytes > 4L * 1024 * 1024 * 1024) {
                                        throw new IOException("ZIP content is too large");
                                    }
                                }
                            }
                        }
                        zis.closeEntry();
                    }
                }
                call.resolve(fileToJS(destination));
            } catch (Exception e) {
                if (destination != null && destination.exists()) {
                    try {
                        deleteRecursive(destination);
                    } catch (Exception ignored) {}
                }
                call.reject("Could not extract ZIP: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void search(PluginCall call) {
        String rootUri = call.getString("rootUri");
        String query = call.getString("query");
        if (rootUri == null || query == null || query.trim().isEmpty()) {
            call.reject("rootUri and query are required");
            return;
        }
        String needle = query.trim().toLowerCase(Locale.ROOT);
        runAsync(() -> {
            try {
                if (!hasAllFilesAccess()) {
                    call.reject("File access permission is not granted");
                    return;
                }
                File root = fileFromUri(rootUri);
                if (root == null || !root.isDirectory()) {
                    call.reject("Search folder is not available");
                    return;
                }
                JSArray entries = new JSArray();
                Deque<File> queue = new ArrayDeque<>();
                queue.add(root);
                int visitedDirs = 0;
                int matches = 0;
                while (!queue.isEmpty() && matches < 200 && visitedDirs < 3000) {
                    File dir = queue.poll();
                    visitedDirs++;
                    File[] children = dir.listFiles();
                    if (children == null) continue;
                    for (File child : children) {
                        if (safeFileName(child).toLowerCase(Locale.ROOT).equals(needle)) {
                            entries.put(fileToJS(child));
                            matches++;
                            if (matches >= 200) break;
                        }
                        if (child.isDirectory()) queue.add(child);
                    }
                }
                JSObject result = new JSObject();
                result.put("entries", entries);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Search failed: " + e.getMessage());
            }
        });
    }

    private static String safeStorageSegment(String value, String fallback) {
        if (value == null) return fallback;
        String cleaned = value.replaceAll("[^A-Za-z0-9._-]", "_");
        if (cleaned.isEmpty() || cleaned.equals(".") || cleaned.equals("..")) return fallback;
        return cleaned;
    }

    /**
     * Cache offline/pin: descarrega um ficheiro Cloud para o armazenamento
     * privado da app (filesDir/offline/files/<fileId>/<name>) para poder ser
     * aberto sem internet. Não precisa de All files access.
     */
    @PluginMethod
    public void saveDownloadToOffline(PluginCall call) {
        String urlString = call.getString("url");
        String fileId = call.getString("fileId");
        String name = call.getString("name");
        JSObject headers = call.getObject("headers");
        if (urlString == null || fileId == null || name == null || name.trim().isEmpty()) {
            call.reject("url, fileId and name are required");
            return;
        }
        String safeId = safeStorageSegment(fileId, "file");
        String safeName = safeStorageSegment(name.trim(), "download");
        runAsync(() -> {
            File target = null;
            try {
                File root = new File(getContext().getFilesDir(), "offline/files/" + safeId);
                if (!root.exists() && !root.mkdirs()) {
                    call.reject("Could not create offline storage");
                    return;
                }
                target = new File(root, safeName);
                if (target.exists() && !target.delete()) {
                    call.reject("Could not replace existing offline file");
                    return;
                }
                streamUrlToFile(urlString, headers, target);
                JSObject result = new JSObject();
                result.put("localUri", Uri.fromFile(target).toString());
                result.put("size", target.length());
                call.resolve(result);
            } catch (Exception e) {
                if (target != null && target.exists()) {
                    try {
                        target.delete();
                    } catch (Exception ignored) {}
                }
                call.reject("Could not save offline copy: " + e.getMessage());
            }
        });
    }

    /**
     * Descarrega um ficheiro Cloud para a cache temporária de partilha
     * (cacheDir/share/<cacheKey>/<name>) para abrir o share sheet nativo.
     */
    @PluginMethod
    public void saveDownloadToCache(PluginCall call) {
        String urlString = call.getString("url");
        String cacheKey = call.getString("cacheKey");
        String name = call.getString("name");
        JSObject headers = call.getObject("headers");
        if (urlString == null || cacheKey == null || name == null || name.trim().isEmpty()) {
            call.reject("url, cacheKey and name are required");
            return;
        }
        String safeKey = safeStorageSegment(cacheKey, "share");
        String safeName = safeStorageSegment(name.trim(), "download");
        runAsync(() -> {
            File target = null;
            try {
                File root = new File(getContext().getCacheDir(), "share/" + safeKey);
                if (!root.exists() && !root.mkdirs()) {
                    call.reject("Could not create share cache");
                    return;
                }
                target = new File(root, safeName);
                if (!target.exists() || target.length() == 0) {
                    File temp = new File(root, safeName + ".tmp");
                    if (temp.exists()) temp.delete();
                    try {
                        streamUrlToFile(urlString, headers, temp);
                        if (!temp.renameTo(target)) {
                            throw new IOException("Could not store file for sharing");
                        }
                    } catch (Exception e) {
                        if (temp.exists()) temp.delete();
                        throw e;
                    }
                }
                JSObject result = new JSObject();
                result.put("localUri", Uri.fromFile(target).toString());
                result.put("size", target.length());
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Could not prepare file to share: " + e.getMessage());
            }
        });
    }

    /** Remove um ficheiro da cache offline privada da app (valida o caminho). */
    @PluginMethod
    public void deleteOfflineFile(PluginCall call) {
        String uriString = call.getString("uri");
        if (uriString == null) {
            call.reject("uri is required");
            return;
        }
        runAsync(() -> {
            try {
                File file = fileFromUri(uriString);
                File offlineRoot = new File(getContext().getFilesDir(), "offline");
                if (file == null || !isSameOrInside(offlineRoot, file)) {
                    call.reject("Not an offline cache file");
                    return;
                }
                if (file.exists()) file.delete();
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not delete offline file: " + e.getMessage());
            }
        });
    }

    private File pdfCacheFile(String cacheKey) {
        File dir = new File(getContext().getCacheDir(), "pdf");
        if (!dir.exists()) dir.mkdirs();
        String safe = safeStorageSegment(cacheKey, "document");
        return new File(dir, safe + ".pdf");
    }

    /**
     * Prepara a pré-visualização nativa de um PDF: descarrega-o para a cache da
     * app (uma vez por versão) e devolve o número de páginas (PdfRenderer).
     */
    @PluginMethod
    public void openPdfPreview(PluginCall call) {
        String urlString = call.getString("url");
        String sourceUri = call.getString("uri");
        String cacheKey = call.getString("cacheKey");
        JSObject headers = call.getObject("headers");
        if (cacheKey == null || (urlString == null && sourceUri == null)) {
            call.reject("url or uri, and cacheKey are required");
            return;
        }
        runAsync(() -> {
            try {
                File cacheFile = pdfCacheFile(cacheKey);
                if (!cacheFile.exists() || cacheFile.length() == 0) {
                    File dir = cacheFile.getParentFile();
                    if (dir != null && !dir.exists() && !dir.mkdirs()) {
                        throw new IOException("Could not create PDF cache directory");
                    }
                    File temp = new File(dir, cacheFile.getName() + ".tmp");
                    if (temp.exists()) temp.delete();
                    try {
                        if (sourceUri != null) {
                            File local = fileFromUri(sourceUri);
                            if (local == null || !local.isFile()) {
                                throw new IOException("Local PDF not found");
                            }
                            try (
                                InputStream in = new FileInputStream(local);
                                OutputStream out = new FileOutputStream(temp)
                            ) {
                                byte[] buffer = new byte[BUFFER_SIZE];
                                int read;
                                while ((read = in.read(buffer)) >= 0) {
                                    out.write(buffer, 0, read);
                                }
                            }
                        } else {
                            streamUrlToFile(urlString, headers, temp);
                        }
                        if (!temp.renameTo(cacheFile)) {
                            throw new IOException("Could not store the PDF in cache");
                        }
                    } catch (Exception e) {
                        if (temp.exists()) temp.delete();
                        throw e;
                    }
                }

                int pageCount;
                ParcelFileDescriptor pfd = null;
                PdfRenderer renderer = null;
                try {
                    pfd = ParcelFileDescriptor.open(
                        cacheFile,
                        ParcelFileDescriptor.MODE_READ_ONLY
                    );
                    renderer = new PdfRenderer(pfd);
                    pageCount = renderer.getPageCount();
                } finally {
                    if (renderer != null) {
                        try {
                            renderer.close();
                        } catch (Exception ignored) {}
                    }
                    if (pfd != null) {
                        try {
                            pfd.close();
                        } catch (Exception ignored) {}
                    }
                }
                if (pageCount <= 0) throw new IOException("PDF has no pages");
                JSObject result = new JSObject();
                result.put("pageCount", pageCount);
                call.resolve(result);
            } catch (SecurityException e) {
                call.reject("This PDF is password-protected or cannot be opened");
            } catch (Exception e) {
                call.reject("Could not open PDF: " + e.getMessage());
            }
        });
    }

    /**
     * Renderiza uma página do PDF em cache para JPEG base64 (viewer in-app).
     */
    @PluginMethod
    public void renderPdfPage(PluginCall call) {
        String cacheKey = call.getString("cacheKey");
        long pageIndex = getLongArg(call, "page", 0L);
        long widthArg = getLongArg(call, "width", 1400L);
        if (cacheKey == null) {
            call.reject("cacheKey is required");
            return;
        }
        runAsync(() -> {
            File cacheFile = pdfCacheFile(cacheKey);
            if (!cacheFile.exists() || cacheFile.length() == 0) {
                call.reject("PDF is not loaded");
                return;
            }
            ParcelFileDescriptor pfd = null;
            PdfRenderer renderer = null;
            PdfRenderer.Page page = null;
            try {
                pfd = ParcelFileDescriptor.open(cacheFile, ParcelFileDescriptor.MODE_READ_ONLY);
                renderer = new PdfRenderer(pfd);
                int count = renderer.getPageCount();
                if (pageIndex < 0 || pageIndex >= count) {
                    call.reject("Invalid PDF page");
                    return;
                }
                page = renderer.openPage((int) pageIndex);
                int targetWidth = (int) Math.max(200L, Math.min(widthArg, 2400L));
                int sourceWidth = Math.max(1, page.getWidth());
                int sourceHeight = Math.max(1, page.getHeight());
                int targetHeight = Math.max(
                    1,
                    (int) Math.round(((double) sourceHeight * targetWidth) / sourceWidth)
                );
                if (targetHeight > 3600) {
                    targetHeight = 3600;
                    targetWidth = Math.max(
                        1,
                        (int) Math.round(((double) sourceWidth * targetHeight) / sourceHeight)
                    );
                }
                Bitmap bitmap = Bitmap.createBitmap(
                    targetWidth,
                    targetHeight,
                    Bitmap.Config.ARGB_8888
                );
                bitmap.eraseColor(Color.WHITE);
                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                bitmap.compress(Bitmap.CompressFormat.JPEG, 88, out);
                bitmap.recycle();
                String imageBase64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                JSObject result = new JSObject();
                result.put("imageBase64", imageBase64);
                result.put("width", targetWidth);
                result.put("height", targetHeight);
                result.put("pageCount", count);
                call.resolve(result);
            } catch (SecurityException e) {
                call.reject("This PDF is password-protected or cannot be opened");
            } catch (Exception e) {
                call.reject("Could not render PDF page: " + e.getMessage());
            } finally {
                if (page != null) {
                    try {
                        page.close();
                    } catch (Exception ignored) {}
                }
                if (renderer != null) {
                    try {
                        renderer.close();
                    } catch (Exception ignored) {}
                }
                if (pfd != null) {
                    try {
                        pfd.close();
                    } catch (Exception ignored) {}
                }
            }
        });
    }

    /**
     * Entrega a fila offline (uploads/downloads) ao WorkManager nativo, que
     * corre em background mesmo com a app fechada. Guarda também os tokens
     * atuais para o Worker renovar sessão quando necessário.
     */
    @PluginMethod
    public void startBackgroundTransfers(PluginCall call) {
        String apiUrl = call.getString("apiUrl");
        String token = call.getString("token");
        String refreshToken = call.getString("refreshToken");
        String workspaceId = call.getString("workspaceId");
        JSArray uploadJobs = call.getArray("uploadJobs");
        JSArray downloadJobs = call.getArray("downloadJobs");
        if (apiUrl == null || token == null || workspaceId == null) {
            call.reject("apiUrl, token and workspaceId are required");
            return;
        }
        int uploadCount = uploadJobs != null ? uploadJobs.length() : 0;
        int downloadCount = downloadJobs != null ? downloadJobs.length() : 0;
        if (uploadCount == 0 && downloadCount == 0) {
            JSObject result = new JSObject();
            result.put("started", false);
            call.resolve(result);
            return;
        }
        try {
            SharedPreferences prefs = getContext()
                .getSharedPreferences(BackgroundTransferWorker.PREFS, Context.MODE_PRIVATE);
            prefs
                .edit()
                .putString("api_url", apiUrl)
                .putString("token", token)
                .putString("refresh_token", refreshToken != null ? refreshToken : "")
                .putString("workspace_id", workspaceId)
                .putString("upload_jobs", uploadJobs != null ? uploadJobs.toString() : "[]")
                .putString("download_jobs", downloadJobs != null ? downloadJobs.toString() : "[]")
                .putBoolean("running", true)
                .putBoolean("session_active", true)
                .commit();
            Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();
            OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(
                BackgroundTransferWorker.class
            )
                .setConstraints(constraints)
                .build();
            WorkManager.getInstance(getContext())
                .enqueueUniqueWork(
                    BackgroundTransferWorker.WORK_NAME,
                    ExistingWorkPolicy.REPLACE,
                    request
                );
            JSObject result = new JSObject();
            result.put("started", true);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not start background transfers: " + e.getMessage());
        }
    }

    /**
     * Estado da fila nativa: se o Worker ainda corre devolve running=true sem
     * consumir; quando terminou devolve os jobs restantes (se algum falhou) e
     * limpa a fila nativa para o JS os reassumir.
     */
    @PluginMethod
    public void recoverBackgroundTransfers(PluginCall call) {
        try {
            SharedPreferences prefs = getContext()
                .getSharedPreferences(BackgroundTransferWorker.PREFS, Context.MODE_PRIVATE);
            boolean running = prefs.getBoolean("running", false);
            JSObject result = new JSObject();
            result.put("running", running);
            result.put("token", prefs.getString("token", ""));
            result.put("refreshToken", prefs.getString("refresh_token", ""));
            if (running) {
                result.put("uploadJobs", new JSArray());
                result.put("downloadJobs", new JSArray());
            } else {
                JSArray uploads = new JSArray();
                JSArray downloads = new JSArray();
                try {
                    uploads = new JSArray(prefs.getString("upload_jobs", "[]"));
                } catch (Exception ignored) {}
                try {
                    downloads = new JSArray(prefs.getString("download_jobs", "[]"));
                } catch (Exception ignored) {}
                result.put("uploadJobs", uploads);
                result.put("downloadJobs", downloads);
                prefs
                    .edit()
                    .putString("upload_jobs", "[]")
                    .putString("download_jobs", "[]")
                    .putBoolean("running", false)
                    .putBoolean("session_active", false)
                    .apply();
            }
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not read background transfers: " + e.getMessage());
        }
    }

    /** Apenas devolve os tokens atuais guardados pelo Worker (para sync no arranque). */
    @PluginMethod
    public void syncBackgroundSession(PluginCall call) {
        SharedPreferences prefs = getContext()
            .getSharedPreferences(BackgroundTransferWorker.PREFS, Context.MODE_PRIVATE);
        boolean active = prefs.getBoolean("session_active", false);
        JSObject result = new JSObject();
        result.put("token", active ? prefs.getString("token", "") : "");
        result.put("refreshToken", active ? prefs.getString("refresh_token", "") : "");
        call.resolve(result);
    }

    /**
     * Abre um ficheiro local com outra app do Android (chooser "Open with"),
     * expondo-o temporariamente via FileProvider (content:// com grant de leitura).
     * Exclui o próprio Ulises do chooser para não criar um loop.
     */
    @PluginMethod
    public void openFile(PluginCall call) {
        String uriString = call.getString("uri");
        String mimeType = call.getString("mimeType");
        if (uriString == null) {
            call.reject("uri is required");
            return;
        }
        runAsync(() -> {
            try {
                File file = fileFromUri(uriString);
                if (file == null || !file.exists() || file.isDirectory()) {
                    call.reject("File is not available");
                    return;
                }
                String mime = mimeType != null && mimeType.contains("/")
                    ? mimeType
                    : mimeTypeFor(file);
                Uri contentUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    file
                );
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(contentUri, mime);
                intent.setClipData(ClipData.newUri(getContext().getContentResolver(), file.getName(), contentUri));
                intent.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                );

                List<ResolveInfo> handlers = getContext()
                    .getPackageManager()
                    .queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
                List<ResolveInfo> external = new ArrayList<>();
                String ownPackage = getContext().getPackageName();
                for (ResolveInfo info : handlers) {
                    if (
                        info.activityInfo != null &&
                        !ownPackage.equals(info.activityInfo.packageName)
                    ) {
                        external.add(info);
                    }
                }
                if (external.isEmpty()) {
                    call.reject("No app installed can open this type of file");
                    return;
                }

                Intent chooser = Intent.createChooser(intent, "Open with");
                ComponentName[] excluded = new ComponentName[] {
                    new ComponentName(getContext(), MainActivity.class),
                };
                chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, excluded);
                chooser.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION
                );
                getBridge()
                    .executeOnMainThread(() -> {
                        try {
                            getActivity().startActivity(chooser);
                            call.resolve();
                        } catch (Exception e) {
                            call.reject("Could not open file: " + e.getMessage());
                        }
                    });
            } catch (Exception e) {
                call.reject("Could not open file: " + e.getMessage());
            }
        });
    }

    private static String safeUpdateVersion(String version) {
        return version == null ? "update" : version.replaceAll("[^A-Za-z0-9._-]", "_");
    }

    private void emitApkUpdateProgress(String phase, long downloaded, long total) {
        JSObject data = new JSObject();
        data.put("phase", phase);
        data.put("downloaded", downloaded);
        data.put("total", total);
        getBridge().executeOnMainThread(() -> notifyListeners("apkUpdateProgress", data));
    }

    /**
     * Descarrega o APK da atualização para a cache interna da app, com eventos
     * de progresso (`apkUpdateProgress`). O ficheiro fica pronto para ser
     * instalado por `installDownloadedApk` via FileProvider.
     */
    @PluginMethod
    public void downloadApkUpdate(PluginCall call) {
        String urlString = call.getString("url");
        String version = call.getString("version");
        if (urlString == null || !urlString.startsWith("https://") || version == null || version.isEmpty()) {
            call.reject("url (https) and version are required");
            return;
        }
        runAsync(() -> {
            HttpURLConnection conn = null;
            File part = null;
            try {
                File dir = new File(getContext().getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) {
                    throw new IOException("Could not create updates directory");
                }
                String safeVersion = safeUpdateVersion(version);
                File target = new File(dir, "Ulises-" + safeVersion + ".apk");
                part = new File(dir, "Ulises-" + safeVersion + ".apk.part");

                URL url = new URL(urlString);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(30_000);
                conn.setReadTimeout(180_000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "Ulises-Android-Updater");
                conn.setRequestProperty("Accept", "application/vnd.android.package-archive");
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    throw new IOException("Download failed (HTTP " + status + ")");
                }
                long total = conn.getContentLengthLong();
                emitApkUpdateProgress("downloading", 0, total);

                long downloaded = 0;
                long lastEmit = 0;
                byte[] buffer = new byte[BUFFER_SIZE];
                try (
                    InputStream in = conn.getInputStream();
                    OutputStream out = new FileOutputStream(part)
                ) {
                    int read;
                    while ((read = in.read(buffer)) >= 0) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        long now = System.currentTimeMillis();
                        if (now - lastEmit >= 150) {
                            emitApkUpdateProgress("downloading", downloaded, total);
                            lastEmit = now;
                        }
                    }
                    out.flush();
                }
                if (downloaded < 100_000) {
                    throw new IOException("Downloaded APK is too small");
                }
                if (total > 0 && downloaded != total) {
                    throw new IOException("Download incomplete (" + downloaded + "/" + total + ")");
                }
                byte[] head = new byte[4];
                try (InputStream in = new FileInputStream(part)) {
                    int read = in.read(head);
                    if (read < 2 || head[0] != 'P' || head[1] != 'K') {
                        throw new IOException("Downloaded file is not a valid APK");
                    }
                }
                if (target.exists() && !target.delete()) {
                    throw new IOException("Could not replace previous update file");
                }
                if (!part.renameTo(target)) {
                    throw new IOException("Could not finalize update file");
                }
                part = null;
                File[] files = dir.listFiles();
                if (files != null) {
                    for (File file : files) {
                        if (!file.equals(target) && file.getName().endsWith(".apk")) {
                            file.delete();
                        }
                    }
                }
                emitApkUpdateProgress("done", downloaded, total);
                JSObject result = new JSObject();
                result.put("path", target.getAbsolutePath());
                result.put("bytes", downloaded);
                call.resolve(result);
            } catch (Exception e) {
                if (part != null && part.exists()) part.delete();
                call.reject("Update download failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    /**
     * Abre o instalador do Android para o APK já descarregado. Se o utilizador
     * ainda não permitiu "instalar apps desconhecidas" para o Ulises, abre as
     * definições respetivas e devolve needsPermission=true.
     */
    @PluginMethod
    public void installDownloadedApk(PluginCall call) {
        String version = call.getString("version");
        if (version == null || version.isEmpty()) {
            call.reject("version is required");
            return;
        }
        Context context = getContext();
        File file = new File(
            new File(context.getCacheDir(), "updates"),
            "Ulises-" + safeUpdateVersion(version) + ".apk"
        );
        if (!file.isFile()) {
            call.reject("Update file not found. Download it again.");
            return;
        }
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.getPackageManager().canRequestPackageInstalls()
        ) {
            Boolean openSettingsArg = call.getBoolean("openSettings", true);
            boolean openSettings = openSettingsArg == null || openSettingsArg;
            if (!openSettings) {
                JSObject result = new JSObject();
                result.put("started", false);
                result.put("needsPermission", true);
                call.resolve(result);
                return;
            }
            getBridge().executeOnMainThread(() -> {
                try {
                    Intent settings = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + context.getPackageName())
                    );
                    settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(settings);
                    JSObject result = new JSObject();
                    result.put("started", false);
                    result.put("needsPermission", true);
                    call.resolve(result);
                } catch (Exception e) {
                    call.reject("Could not open install permission settings: " + e.getMessage());
                }
            });
            return;
        }
        getBridge().executeOnMainThread(() -> {
            try {
                Uri apkUri = FileProvider.getUriForFile(
                    context,
                    context.getPackageName() + ".fileprovider",
                    file
                );
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                intent.setClipData(
                    ClipData.newUri(context.getContentResolver(), file.getName(), apkUri)
                );
                intent.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK
                );
                context.startActivity(intent);
                JSObject result = new JSObject();
                result.put("started", true);
                result.put("needsPermission", false);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Could not open APK installer: " + e.getMessage());
            }
        });
    }

    /**
     * Resolve um URI externo (ACTION_VIEW de outra app) para um caminho local
     * quando possível (file:// ou ExternalStorageProvider), para abrir a pasta
     * no explorador Local.
     */
    @PluginMethod
    public void resolveExternalPath(PluginCall call) {
        String raw = call.getString("uri");
        runAsync(() -> {
            JSObject result = new JSObject();
            result.put("exists", false);
            result.put("isDirectory", false);
            try {
                if (raw == null) {
                    call.resolve(result);
                    return;
                }
                Uri uri = Uri.parse(raw);
                String scheme = uri.getScheme();
                String path = null;
                if ("file".equalsIgnoreCase(scheme)) {
                    path = uri.getPath();
                } else if ("content".equalsIgnoreCase(scheme)) {
                    String authority = uri.getAuthority();
                    if (
                        authority != null && authority.equals("com.android.externalstorage.documents")
                    ) {
                        String docId = null;
                        try {
                            docId = DocumentsContract.getDocumentId(uri);
                        } catch (Exception ignored) {}
                        if (docId == null) {
                            try {
                                docId = DocumentsContract.getTreeDocumentId(uri);
                            } catch (Exception ignored) {}
                        }
                        if (docId != null) {
                            int colon = docId.indexOf(':');
                            String volume = colon >= 0 ? docId.substring(0, colon) : "primary";
                            String rel = colon >= 0 ? docId.substring(colon + 1) : docId;
                            String root = "primary".equalsIgnoreCase(volume)
                                ? Environment.getExternalStorageDirectory().getAbsolutePath()
                                : "/storage/" + volume;
                            path = rel.isEmpty()
                                ? root
                                : new File(root, rel).getAbsolutePath();
                        }
                    }
                }
                if (path != null) {
                    File file = new File(path);
                    result.put("path", file.getAbsolutePath());
                    result.put("exists", file.exists());
                    result.put("isDirectory", file.isDirectory());
                }
                call.resolve(result);
            } catch (Exception e) {
                call.resolve(result);
            }
        });
    }
}
