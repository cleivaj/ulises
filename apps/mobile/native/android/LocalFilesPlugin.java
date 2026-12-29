package com.ulises.app;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Acesso a ficheiros locais via Storage Access Framework (SAF).
 *
 * O utilizador escolhe uma ou mais pastas no seletor do Android; a app guarda
 * a permissão persistente (takePersistableUriPermission) e passa a poder
 * listar/gerir apenas essas árvores. Uploads para o Cloud e downloads para o
 * dispositivo são feitos em streaming (nunca carregam o ficheiro inteiro em
 * memória).
 */
@CapacitorPlugin(name = "LocalFiles")
public class LocalFilesPlugin extends Plugin {

    private static final String PREFS = "ulises_local_files";
    private static final String KEY_ROOTS = "roots";
    private static final int BUFFER_SIZE = 64 * 1024;

    private SharedPreferences prefs;

    @Override
    public void load() {
        prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }

    private DocumentFile docFromUri(String uriString) {
        if (uriString == null) return null;
        try {
            return DocumentFile.fromTreeUri(getContext(), Uri.parse(uriString));
        } catch (Exception e) {
            return null;
        }
    }

    private static String safeName(DocumentFile file) {
        String name = file.getName();
        return name == null || name.trim().isEmpty() ? "Unnamed" : name;
    }

    private static JSObject entryToJS(DocumentFile file) {
        JSObject obj = new JSObject();
        obj.put("uri", file.getUri().toString());
        obj.put("name", safeName(file));
        boolean isDir = file.isDirectory();
        obj.put("isDirectory", isDir);
        obj.put("size", isDir ? 0L : Math.max(0L, file.length()));
        obj.put("lastModified", Math.max(0L, file.lastModified()));
        String type = file.getType();
        obj.put("mimeType", type != null ? type : "application/octet-stream");
        return obj;
    }

    private void runAsync(Runnable task) {
        new Thread(task, "UlisesLocalFiles").start();
    }

    private Set<String> storedRoots() {
        Set<String> stored = prefs.getStringSet(KEY_ROOTS, Collections.emptySet());
        return new HashSet<>(stored != null ? stored : Collections.emptySet());
    }

    @PluginMethod
    public void listRoots(PluginCall call) {
        runAsync(() -> {
            try {
                List<JSObject> roots = new ArrayList<>();
                for (String raw : storedRoots()) {
                    Uri uri = Uri.parse(raw);
                    DocumentFile doc = DocumentFile.fromTreeUri(getContext(), uri);
                    if (doc == null || !doc.exists()) continue;
                    JSObject root = new JSObject();
                    root.put("uri", raw);
                    root.put("name", safeName(doc));
                    roots.add(root);
                }
                roots.sort(
                    Comparator.comparing(
                        (JSObject root) ->
                            String.valueOf(root.optString("name")).toLowerCase(Locale.ROOT)
                    )
                );
                JSArray array = new JSArray();
                for (JSObject root : roots) array.put(root);
                JSObject result = new JSObject();
                result.put("roots", array);
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Could not list local folders: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void addRoot(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        startActivityForResult(call, intent, "handleTreeResult");
    }

    @ActivityCallback
    private void handleTreeResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (
            result.getResultCode() != Activity.RESULT_OK ||
            result.getData() == null ||
            result.getData().getData() == null
        ) {
            // Cancelado pelo utilizador: resolve null (não é erro na UI).
            call.resolve();
            return;
        }
        Intent data = result.getData();
        Uri uri = data.getData();
        int takeFlags =
            data.getFlags() &
            (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if ((takeFlags & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) {
            takeFlags |= Intent.FLAG_GRANT_READ_URI_PERMISSION;
        }
        final int persistFlags = takeFlags;
        runAsync(() -> {
            try {
                resolver().takePersistableUriPermission(uri, persistFlags);
                String raw = uri.toString();
                Set<String> roots = storedRoots();
                roots.add(raw);
                prefs.edit().putStringSet(KEY_ROOTS, roots).apply();
                DocumentFile doc = DocumentFile.fromTreeUri(getContext(), uri);
                JSObject out = new JSObject();
                out.put("uri", raw);
                out.put("name", doc != null ? safeName(doc) : "Local folder");
                call.resolve(out);
            } catch (SecurityException e) {
                call.reject("Could not keep access to that folder");
            } catch (Exception e) {
                call.reject("Could not add folder: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void removeRoot(PluginCall call) {
        String raw = call.getString("uri");
        if (raw == null || raw.trim().isEmpty()) {
            call.reject("uri is required");
            return;
        }
        runAsync(() -> {
            try {
                Uri uri = Uri.parse(raw);
                try {
                    resolver()
                        .releasePersistableUriPermission(
                            uri,
                            Intent.FLAG_GRANT_READ_URI_PERMISSION |
                            Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        );
                } catch (SecurityException ignored) {
                    try {
                        resolver()
                            .releasePersistableUriPermission(
                                uri,
                                Intent.FLAG_GRANT_READ_URI_PERMISSION
                            );
                    } catch (SecurityException ignored2) {}
                    try {
                        resolver()
                            .releasePersistableUriPermission(
                                uri,
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                            );
                    } catch (SecurityException ignored3) {}
                }
                Set<String> roots = storedRoots();
                roots.remove(raw);
                prefs.edit().putStringSet(KEY_ROOTS, roots).apply();
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not remove folder access: " + e.getMessage());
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
                DocumentFile dir = docFromUri(uriString);
                if (dir == null || !dir.exists()) {
                    call.reject("This folder is no longer available");
                    return;
                }
                if (!dir.isDirectory()) {
                    call.reject("Not a folder");
                    return;
                }
                DocumentFile[] children = dir.listFiles();
                List<DocumentFile> sorted = new ArrayList<>(
                    children != null ? Arrays.asList(children) : Collections.emptyList()
                );
                sorted.sort((a, b) -> {
                    if (a.isDirectory() != b.isDirectory()) return a.isDirectory() ? -1 : 1;
                    return safeName(a).compareToIgnoreCase(safeName(b));
                });
                JSArray entries = new JSArray();
                for (DocumentFile child : sorted) {
                    if (!child.exists()) continue;
                    entries.put(entryToJS(child));
                }
                JSObject result = new JSObject();
                result.put("entries", entries);
                call.resolve(result);
            } catch (SecurityException e) {
                call.reject("Access to this folder was revoked");
            } catch (Exception e) {
                call.reject("Could not read folder: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void createFolder(PluginCall call) {
        String parentUri = call.getString("parentUri");
        String name = call.getString("name");
        if (parentUri == null || name == null || name.trim().isEmpty()) {
            call.reject("parentUri and name are required");
            return;
        }
        String trimmed = name.trim();
        runAsync(() -> {
            try {
                DocumentFile parent = docFromUri(parentUri);
                if (parent == null || !parent.exists() || !parent.isDirectory()) {
                    call.reject("Parent folder is not available");
                    return;
                }
                DocumentFile created = parent.createDirectory(trimmed);
                if (created == null) {
                    call.reject("Could not create folder");
                    return;
                }
                call.resolve(entryToJS(created));
            } catch (Exception e) {
                call.reject("Could not create folder: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void rename(PluginCall call) {
        String uriString = call.getString("uri");
        String newName = call.getString("newName");
        if (uriString == null || newName == null || newName.trim().isEmpty()) {
            call.reject("uri and newName are required");
            return;
        }
        String trimmed = newName.trim();
        runAsync(() -> {
            try {
                DocumentFile doc = docFromUri(uriString);
                if (doc == null || !doc.exists()) {
                    call.reject("Item is no longer available");
                    return;
                }
                if (!doc.renameTo(trimmed)) {
                    call.reject("Could not rename this item");
                    return;
                }
                DocumentFile refreshed = docFromUri(uriString);
                JSObject out = entryToJS(refreshed != null ? refreshed : doc);
                out.put("name", trimmed);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Could not rename: " + e.getMessage());
            }
        });
    }

    private boolean deleteRecursive(DocumentFile doc) {
        if (doc.isDirectory()) {
            DocumentFile[] children = doc.listFiles();
            if (children != null) {
                for (DocumentFile child : children) {
                    if (!deleteRecursive(child)) return false;
                }
            }
        }
        return doc.delete();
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
                DocumentFile doc = docFromUri(uriString);
                if (doc == null || !doc.exists()) {
                    call.resolve();
                    return;
                }
                if (!deleteRecursive(doc)) {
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
     * Envia um intervalo [offset, offset+length) de um content:// URI para o
     * URL pré-assinado do storage (PUT), em streaming. length < 0 = até EOF.
     */
    @PluginMethod
    public void uploadToUrl(PluginCall call) {
        String uriString = call.getString("uri");
        String urlString = call.getString("url");
        JSObject headers = call.getObject("headers");
        Long offsetArg = call.getLong("offset", 0L);
        Long lengthArg = call.getLong("length", -1L);
        if (uriString == null || urlString == null) {
            call.reject("uri and url are required");
            return;
        }
        long offset = offsetArg != null ? Math.max(0L, offsetArg) : 0L;
        long length = lengthArg != null ? lengthArg : -1L;

        runAsync(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlString);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("PUT");
                conn.setDoOutput(true);
                conn.setConnectTimeout(30_000);
                conn.setReadTimeout(180_000);
                conn.setRequestProperty("User-Agent", "Ulises-Android");
                if (headers != null) {
                    Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        if (key == null || key.equalsIgnoreCase("Content-Length")) continue;
                        String value = headers.optString(key, null);
                        if (value != null) conn.setRequestProperty(key, value);
                    }
                }
                if (length >= 0) conn.setFixedLengthStreamingMode(length);
                else conn.setChunkedStreamingMode(BUFFER_SIZE);

                InputStream rawIn = resolver().openInputStream(Uri.parse(uriString));
                if (rawIn == null) throw new IOException("Could not open local file");
                try (InputStream in = rawIn) {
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

    private static String uniqueChildName(DocumentFile parent, String desired) {
        Set<String> existing = new HashSet<>();
        DocumentFile[] children = parent.listFiles();
        if (children != null) {
            for (DocumentFile child : children) {
                String name = child.getName();
                if (name != null) existing.add(name.toLowerCase(Locale.ROOT));
            }
        }
        if (!existing.contains(desired.toLowerCase(Locale.ROOT))) return desired;
        int dot = desired.lastIndexOf('.');
        String base = dot > 0 ? desired.substring(0, dot) : desired;
        String ext = dot > 0 ? desired.substring(dot) : "";
        for (int i = 1; i < 1000; i++) {
            String candidate = base + " (" + i + ")" + ext;
            if (!existing.contains(candidate.toLowerCase(Locale.ROOT))) return candidate;
        }
        return base + " (" + System.currentTimeMillis() + ")" + ext;
    }

    /**
     * Descarrega um URL (ex.: GET pré-assinado do R2) diretamente para um
     * ficheiro novo dentro da pasta SAF escolhida, em streaming.
     */
    @PluginMethod
    public void downloadToFolder(PluginCall call) {
        String urlString = call.getString("url");
        String parentUri = call.getString("parentUri");
        String name = call.getString("name");
        String mimeType = call.getString("mimeType");
        JSObject headers = call.getObject("headers");
        if (urlString == null || parentUri == null) {
            call.reject("url and parentUri are required");
            return;
        }
        String desiredName =
            name != null && !name.trim().isEmpty() ? name.trim() : "download";
        String finalMime =
            mimeType != null && mimeType.contains("/")
                ? mimeType
                : "application/octet-stream";

        runAsync(() -> {
            DocumentFile created = null;
            HttpURLConnection conn = null;
            try {
                DocumentFile parent = docFromUri(parentUri);
                if (parent == null || !parent.exists() || !parent.isDirectory()) {
                    call.reject("Destination folder is not available");
                    return;
                }
                String uniqueName = uniqueChildName(parent, desiredName);
                created = parent.createFile(finalMime, uniqueName);
                if (created == null) {
                    call.reject("Could not create the destination file");
                    return;
                }

                URL url = new URL(urlString);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(30_000);
                conn.setReadTimeout(180_000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "Ulises-Android");
                if (headers != null) {
                    Iterator<String> keys = headers.keys();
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

                InputStream rawIn = conn.getInputStream();
                OutputStream rawOut = resolver().openOutputStream(created.getUri(), "w");
                if (rawIn == null || rawOut == null) {
                    throw new IOException("Could not open destination file");
                }
                try (
                    InputStream in = rawIn;
                    OutputStream out = rawOut
                ) {
                    byte[] buffer = new byte[BUFFER_SIZE];
                    int read;
                    while ((read = in.read(buffer)) >= 0) out.write(buffer, 0, read);
                    out.flush();
                }
                call.resolve(entryToJS(created));
            } catch (Exception e) {
                if (created != null) {
                    try {
                        created.delete();
                    } catch (Exception ignored) {}
                }
                call.reject("Could not save file to device: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }
}
