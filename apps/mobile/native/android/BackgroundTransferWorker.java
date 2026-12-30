package com.ulises.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLConnection;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Fila nativa de uploads/downloads em background (WorkManager).
 *
 * A app entrega a fila offline ao plugin quando vai para segundo plano; o
 * WorkManager corre este Worker quando há rede, mesmo com a app fechada,
 * e guarda o progresso/que resta na SharedPreferences. Ao voltar à app, o JS
 * recupera os jobs restantes e os tokens atualizados.
 */
public class BackgroundTransferWorker extends Worker {

    public static final String PREFS = "ulises_background";
    public static final String WORK_NAME = "ulises-background-transfers";

    public BackgroundTransferWorker(
        @NonNull Context context,
        @NonNull WorkerParameters params
    ) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context context = getApplicationContext();
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putBoolean("running", true).commit();
        try {
            String apiUrl = prefs.getString("api_url", "");
            String token = prefs.getString("token", "");
            String refreshToken = prefs.getString("refresh_token", "");
            String workspaceId = prefs.getString("workspace_id", "");
            if (apiUrl.isEmpty() || workspaceId.isEmpty()) {
                return Result.success();
            }
            Engine engine = new Engine(prefs, apiUrl, token, refreshToken, workspaceId);

            List<JSONObject> uploads = parseList(prefs.getString("upload_jobs", "[]"));
            while (!uploads.isEmpty()) {
                JSONObject job = uploads.get(0);
                try {
                    engine.processUploadJob(job);
                    uploads.remove(0);
                    saveList(prefs, "upload_jobs", uploads);
                } catch (Exception e) {
                    saveList(prefs, "upload_jobs", uploads);
                    return Result.success();
                }
            }

            List<JSONObject> downloads = parseList(prefs.getString("download_jobs", "[]"));
            while (!downloads.isEmpty()) {
                JSONObject job = downloads.get(0);
                try {
                    engine.processDownloadJob(job);
                    downloads.remove(0);
                    saveList(prefs, "download_jobs", downloads);
                } catch (Exception e) {
                    saveList(prefs, "download_jobs", downloads);
                    return Result.success();
                }
            }
            return Result.success();
        } catch (Exception e) {
            return Result.success();
        } finally {
            prefs.edit().putBoolean("running", false).commit();
        }
    }

    private static List<JSONObject> parseList(String raw) {
        List<JSONObject> list = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(raw == null ? "[]" : raw);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item != null) list.add(item);
            }
        } catch (Exception ignored) {}
        return list;
    }

    private static void saveList(SharedPreferences prefs, String key, List<JSONObject> list) {
        JSONArray array = new JSONArray();
        for (JSONObject item : list) array.put(item);
        prefs.edit().putString(key, array.toString()).commit();
    }

    private static String optNullableString(JSONObject obj, String key) {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return null;
        return obj.optString(key, null);
    }

    private static String readStream(InputStream in) throws IOException {
        if (in == null) return "";
        try (InputStream stream = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = stream.read(buffer)) >= 0) {
                out.write(buffer, 0, read);
            }
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }

    private static class ApiError extends Exception {
        final int status;
        final String code;

        ApiError(int status, String code, String message) {
            super(message);
            this.status = status;
            this.code = code;
        }
    }

    private static class Engine {
        private final SharedPreferences prefs;
        private final String apiUrl;
        private final String workspaceId;
        private String accessToken;
        private String refreshToken;

        Engine(
            SharedPreferences prefs,
            String apiUrl,
            String accessToken,
            String refreshToken,
            String workspaceId
        ) {
            this.prefs = prefs;
            this.apiUrl = apiUrl.endsWith("/") ? apiUrl.substring(0, apiUrl.length() - 1) : apiUrl;
            this.accessToken = accessToken == null ? "" : accessToken;
            this.refreshToken = refreshToken == null ? "" : refreshToken;
            this.workspaceId = workspaceId;
        }

        private void refreshSession() throws Exception {
            if (refreshToken.isEmpty()) throw new IOException("Session expired");
            HttpURLConnection conn = null;
            try {
                URL url = new URL(apiUrl + "/auth/refresh");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(60000);
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("Accept", "application/json");
                byte[] body = new JSONObject()
                    .put("refreshToken", refreshToken)
                    .toString()
                    .getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(body.length);
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(body);
                }
                int status = conn.getResponseCode();
                String text = readStream(
                    status >= 200 && status < 400 ? conn.getInputStream() : conn.getErrorStream()
                );
                if (status < 200 || status >= 400) {
                    throw new IOException("Session refresh failed (HTTP " + status + ")");
                }
                JSONObject payload = new JSONObject(text).optJSONObject("payload");
                if (payload == null) throw new IOException("Invalid refresh response");
                String nextToken = payload.optString("token", "");
                String nextRefresh = payload.optString("refreshToken", "");
                if (nextToken.isEmpty() || nextRefresh.isEmpty()) {
                    throw new IOException("Invalid refresh response");
                }
                accessToken = nextToken;
                refreshToken = nextRefresh;
                prefs
                    .edit()
                    .putString("token", accessToken)
                    .putString("refresh_token", refreshToken)
                    .commit();
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        JSONObject request(String method, String path, JSONObject body) throws Exception {
            return request(method, path, body, true);
        }

        private JSONObject request(
            String method,
            String path,
            JSONObject body,
            boolean allowRefresh
        ) throws Exception {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(apiUrl + path);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod(method);
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(180000);
                conn.setRequestProperty("Accept", "application/json");
                conn.setRequestProperty("User-Agent", "Ulises-Android-Background");
                if (!accessToken.isEmpty()) {
                    conn.setRequestProperty("Authorization", "Bearer " + accessToken);
                }
                conn.setRequestProperty("X-Workspace-Id", workspaceId);
                if (body != null) {
                    byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/json");
                    conn.setFixedLengthStreamingMode(bytes.length);
                    try (OutputStream out = conn.getOutputStream()) {
                        out.write(bytes);
                    }
                }
                int status = conn.getResponseCode();
                String text = readStream(
                    status >= 200 && status < 400 ? conn.getInputStream() : conn.getErrorStream()
                );
                JSONObject json = text.isEmpty() ? new JSONObject() : new JSONObject(text);
                if (status == 401 && allowRefresh && !refreshToken.isEmpty()) {
                    conn.disconnect();
                    conn = null;
                    refreshSession();
                    return request(method, path, body, false);
                }
                if (status < 200 || status >= 400) {
                    throw new ApiError(
                        status,
                        json.optString("errorCode", ""),
                        json.optString("message", "HTTP " + status)
                    );
                }
                return json;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        private JSONObject payload(JSONObject response) throws IOException {
            JSONObject payload = response.optJSONObject("payload");
            if (payload == null) throw new IOException("Invalid API response");
            return payload;
        }

        void processUploadJob(JSONObject job) throws Exception {
            JSONArray entries = job.optJSONArray("entries");
            if (entries == null) return;
            String parentId = optNullableString(job, "parentId");
            for (int i = 0; i < entries.length(); i++) {
                JSONObject entry = entries.optJSONObject(i);
                if (entry == null) continue;
                File file = fileFromUri(entry.optString("uri", ""));
                if (file != null && file.exists()) {
                    walkLocalFile(file, parentId);
                }
            }
        }

        private void walkLocalFile(File file, String parentId) throws Exception {
            if (file.isDirectory()) {
                String folderId = ensureCloudFolder(parentId, file.getName());
                File[] children = file.listFiles();
                if (children != null) {
                    for (File child : children) walkLocalFile(child, folderId);
                }
                return;
            }
            if (file.length() > 0) uploadLocalFile(file, parentId);
        }

        private String ensureCloudFolder(String parentId, String name) throws Exception {
            try {
                JSONObject body = new JSONObject().put("name", name);
                body.put("parentId", parentId == null ? JSONObject.NULL : parentId);
                JSONObject created = payload(request("POST", "/files/folders", body));
                return created.getString("id");
            } catch (ApiError error) {
                if (error.status != 409 || !"NAME_ALREADY_EXISTS".equals(error.code)) {
                    throw error;
                }
                String path = "/files";
                if (parentId != null) {
                    path += "?parentId=" + URLEncoder.encode(parentId, "UTF-8");
                }
                JSONObject listing = payload(request("GET", path, null));
                JSONArray items = listing.optJSONArray("items");
                if (items != null) {
                    for (int i = 0; i < items.length(); i++) {
                        JSONObject item = items.optJSONObject(i);
                        if (
                            item != null &&
                            "FOLDER".equals(item.optString("kind")) &&
                            name.equals(item.optString("name"))
                        ) {
                            return item.getString("id");
                        }
                    }
                }
                throw error;
            }
        }

        private void uploadLocalFile(File file, String parentId) throws Exception {
            long size = file.length();
            String name = file.getName();
            String mime = guessMime(name);
            JSONObject presignBody = new JSONObject()
                .put("name", name)
                .put("mimeType", mime)
                .put("size", size);
            presignBody.put("parentId", parentId == null ? JSONObject.NULL : parentId);
            JSONObject presign = payload(request("POST", "/files/upload/presign", presignBody));
            String uploadId = presign.getString("uploadId");
            String mode = presign.optString("mode", "SINGLE");
            if ("SINGLE".equals(mode)) {
                String uploadUrl = presign.optString("uploadUrl", "");
                if (uploadUrl.isEmpty()) throw new IOException("Missing upload URL");
                putFileRange(file, 0, size, uploadUrl, presign.optJSONObject("headers"));
            } else {
                long partSize = presign.getLong("partSize");
                int totalParts = presign.getInt("totalParts");
                int startPart = 1;
                while (startPart <= totalParts) {
                    int endPart = Math.min(totalParts, startPart + 49);
                    JSONArray numbers = new JSONArray();
                    for (int n = startPart; n <= endPart; n++) numbers.put(n);
                    JSONObject body = new JSONObject().put("partNumbers", numbers);
                    JSONObject partsPayload = payload(
                        request("POST", "/files/upload/" + uploadId + "/parts/presign", body)
                    );
                    JSONArray parts = partsPayload.optJSONArray("parts");
                    if (parts != null) {
                        for (int i = 0; i < parts.length(); i++) {
                            JSONObject part = parts.getJSONObject(i);
                            int partNumber = part.getInt("partNumber");
                            long start = (partNumber - 1) * partSize;
                            long end = Math.min(start + partSize, size);
                            putFileRange(
                                file,
                                start,
                                end - start,
                                part.getString("url"),
                                part.optJSONObject("headers")
                            );
                        }
                    }
                    startPart = endPart + 1;
                }
            }
            request(
                "POST",
                "/files/upload/complete",
                new JSONObject().put("uploadId", uploadId)
            );
        }

        private void putFileRange(
            File file,
            long offset,
            long length,
            String urlString,
            JSONObject headers
        ) throws Exception {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(urlString).openConnection();
                conn.setRequestMethod("PUT");
                conn.setDoOutput(true);
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(180000);
                conn.setRequestProperty("User-Agent", "Ulises-Android-Background");
                if (headers != null) {
                    Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        if (key == null || key.equalsIgnoreCase("Content-Length")) continue;
                        String value = headers.optString(key, null);
                        if (value != null) conn.setRequestProperty(key, value);
                    }
                }
                conn.setRequestProperty("Content-Length", Long.toString(length));
                conn.setFixedLengthStreamingMode(length);
                try (
                    InputStream in = new FileInputStream(file);
                    OutputStream out = conn.getOutputStream()
                ) {
                    long remainingSkip = offset;
                    byte[] buffer = new byte[64 * 1024];
                    while (remainingSkip > 0) {
                        int read = in.read(
                            buffer,
                            0,
                            (int) Math.min(buffer.length, remainingSkip)
                        );
                        if (read < 0) throw new IOException("Unexpected end of local file");
                        remainingSkip -= read;
                    }
                    long remaining = length;
                    while (remaining > 0) {
                        int read = in.read(buffer, 0, (int) Math.min(buffer.length, remaining));
                        if (read < 0) throw new IOException("Unexpected end of local file");
                        out.write(buffer, 0, read);
                        remaining -= read;
                    }
                    out.flush();
                }
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    throw new IOException("Storage rejected the upload (HTTP " + status + ")");
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        void processDownloadJob(JSONObject job) throws Exception {
            JSONObject entry = job.optJSONObject("entry");
            String parentUri = job.optString("parentUri", "");
            File parent = fileFromUri(parentUri);
            if (entry == null || parent == null || !parent.isDirectory()) {
                throw new IOException("Destination folder is not available");
            }
            if ("FOLDER".equals(entry.optString("kind"))) {
                downloadFolder(entry, parent);
            } else {
                downloadFile(entry, parent);
            }
        }

        private void downloadFolder(JSONObject folder, File parentFolder) throws Exception {
            String name = folder.optString("name", "folder");
            File destination = uniqueFile(parentFolder, name);
            if (!destination.mkdirs() && !destination.isDirectory()) {
                throw new IOException("Could not create local folder");
            }
            String path =
                "/files?parentId=" + URLEncoder.encode(folder.getString("id"), "UTF-8");
            JSONObject listing = payload(request("GET", path, null));
            JSONArray items = listing.optJSONArray("items");
            if (items == null) return;
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                if ("FOLDER".equals(item.optString("kind"))) {
                    downloadFolder(item, destination);
                } else {
                    downloadFile(item, destination);
                }
            }
        }

        private void downloadFile(JSONObject entry, File parentFolder) throws Exception {
            String id = entry.getString("id");
            String name = entry.optString("name", "download");
            JSONObject data = payload(request("GET", "/files/" + id + "/download", null));
            String url = data.getString("url");
            File target = uniqueFile(parentFolder, name);
            try {
                downloadUrlToFile(url, target);
            } catch (Exception e) {
                if (target.exists()) target.delete();
                throw e;
            }
        }

        private void downloadUrlToFile(String urlString, File destination) throws Exception {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(urlString).openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(30000);
                conn.setReadTimeout(180000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "Ulises-Android-Background");
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    throw new IOException("Download failed (HTTP " + status + ")");
                }
                try (
                    InputStream in = conn.getInputStream();
                    OutputStream out = new FileOutputStream(destination)
                ) {
                    byte[] buffer = new byte[64 * 1024];
                    int read;
                    while ((read = in.read(buffer)) >= 0) {
                        out.write(buffer, 0, read);
                    }
                    out.flush();
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
    }

    private static File fileFromUri(String uriString) {
        if (uriString == null || uriString.isEmpty()) return null;
        try {
            if (uriString.startsWith("file://")) {
                String path = Uri.parse(uriString).getPath();
                return path != null ? new File(path) : null;
            }
            return new File(uriString);
        } catch (Exception e) {
            return null;
        }
    }

    private static String guessMime(String name) {
        String type = URLConnection.guessContentTypeFromName(name);
        return type != null ? type : "application/octet-stream";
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
}
