#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine as _;
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{Emitter, Manager};
use url::Url;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Entry {
    uri: String,
    name: String,
    is_directory: bool,
    size: u64,
    last_modified: i64,
    mime_type: String,
}

#[derive(Serialize)]
struct Root {
    uri: String,
    name: String,
}

#[derive(Serialize)]
struct RootsResult {
    roots: Vec<Root>,
}

#[derive(Serialize)]
struct EntriesResult {
    entries: Vec<Entry>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SavedFile {
    local_uri: String,
    size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PdfOpen {
    page_count: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PdfPage {
    image_base64: String,
    width: u32,
    height: u32,
    page_count: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalPath {
    path: String,
    exists: bool,
    is_directory: bool,
}

#[derive(Serialize)]
struct GrantedResult {
    granted: bool,
}

fn now_millis(time: SystemTime) -> i64 {
    time.duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/"))
}

fn path_from_uri(uri: &str) -> Result<PathBuf, String> {
    if uri.starts_with("file://") {
        let url = Url::parse(uri).map_err(|e| format!("Invalid URI: {e}"))?;
        url.to_file_path()
            .map_err(|_| "Invalid file URI".to_string())
    } else {
        Ok(PathBuf::from(uri))
    }
}

fn uri_from_path(path: &Path) -> String {
    let absolute = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir()
            .map(|cwd| cwd.join(path))
            .unwrap_or_else(|_| path.to_path_buf())
    };
    let canonical = fs::canonicalize(&absolute).unwrap_or(absolute);
    Url::from_file_path(&canonical)
        .map(|url| url.to_string())
        .unwrap_or_else(|_| format!("file://{}", canonical.to_string_lossy()))
}

fn safe_segment(value: &str, fallback: &str) -> String {
    let cleaned: String = value
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        fallback.to_string()
    } else {
        cleaned
    }
}

fn valid_name(name: &str) -> bool {
    let trimmed = name.trim();
    !trimmed.is_empty()
        && trimmed != "."
        && trimmed != ".."
        && !trimmed.contains('/')
        && !trimmed.contains('\\')
}

fn entry_from_path(path: &Path) -> Result<Entry, String> {
    let meta = fs::metadata(path).map_err(|e| format!("Could not read metadata: {e}"))?;
    let is_dir = meta.is_dir();
    let name = path
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string());
    let mime_type = if is_dir {
        "inode/directory".to_string()
    } else {
        mime_guess::from_path(path)
            .first_or_octet_stream()
            .to_string()
    };
    Ok(Entry {
        uri: uri_from_path(path),
        name,
        is_directory: is_dir,
        size: if is_dir { 0 } else { meta.len() },
        last_modified: meta.modified().map(now_millis).unwrap_or(0),
        mime_type,
    })
}

fn unique_path(parent: &Path, desired: &str) -> PathBuf {
    let safe = desired.replace('/', "_").replace('\\', "_");
    let candidate = parent.join(&safe);
    if !candidate.exists() {
        return candidate;
    }
    let (base, ext) = match safe.rfind('.') {
        Some(index) if index > 0 => (&safe[..index], &safe[index..]),
        _ => (safe.as_str(), ""),
    };
    for i in 1..1000 {
        let candidate = parent.join(format!("{base} ({i}){ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    parent.join(format!(
        "{base} ({}){ext}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    ))
}

fn is_same_or_inside(dir: &Path, candidate: &Path) -> bool {
    let dir_canon = fs::canonicalize(dir).unwrap_or_else(|_| dir.to_path_buf());
    let cand_canon = fs::canonicalize(candidate).unwrap_or_else(|_| candidate.to_path_buf());
    cand_canon == dir_canon || cand_canon.starts_with(&dir_canon)
}

fn copy_recursive(source: &Path, destination: &Path) -> Result<(), String> {
    if source.is_dir() {
        fs::create_dir_all(destination).map_err(|e| e.to_string())?;
        for child in fs::read_dir(source).map_err(|e| e.to_string())? {
            let child = child.map_err(|e| e.to_string())?;
            copy_recursive(&child.path(), &destination.join(child.file_name()))?;
        }
        return Ok(());
    }
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::copy(source, destination).map_err(|e| e.to_string())?;
    Ok(())
}

fn delete_recursive(path: &Path) -> Result<(), String> {
    if !path.exists() {
        return Ok(());
    }
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| e.to_string())
    } else {
        fs::remove_file(path).map_err(|e| e.to_string())
    }
}

fn open_path(path: &Path) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open file: {e}"))
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open file: {e}"))
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", ""])
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open file: {e}"))
    }
}

fn open_url(url: &str) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open URL: {e}"))
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(url)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open URL: {e}"))
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/C", "start", ""])
            .arg(url)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open URL: {e}"))
    }
}

fn build_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .redirect(reqwest::redirect::Policy::limited(10))
        .timeout(Duration::from_secs(600))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))
}

fn apply_headers(
    mut builder: reqwest::blocking::RequestBuilder,
    headers: &Option<HashMap<String, String>>,
) -> reqwest::blocking::RequestBuilder {
    if let Some(map) = headers {
        for (key, value) in map {
            if !key.eq_ignore_ascii_case("content-length") {
                builder = builder.header(key, value);
            }
        }
    }
    builder
}

fn download_to_file(
    url: &str,
    headers: Option<HashMap<String, String>>,
    destination: &Path,
) -> Result<u64, String> {
    let client = build_client()?;
    let request = apply_headers(client.get(url), &headers);
    let mut response = request.send().map_err(|e| format!("Download failed: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("Download failed (HTTP {})", response.status()));
    }
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut file = File::create(destination).map_err(|e| e.to_string())?;
    std::io::copy(&mut response, &mut file).map_err(|e| e.to_string())
}

fn upload_blocking(
    uri: &str,
    url: &str,
    headers: Option<HashMap<String, String>>,
    offset: i64,
    length: i64,
) -> Result<(), String> {
    let path = path_from_uri(uri)?;
    let mut file = File::open(&path).map_err(|e| format!("Could not open local file: {e}"))?;
    if offset > 0 {
        file.seek(SeekFrom::Start(offset as u64))
            .map_err(|e| e.to_string())?;
    }
    let mut data = Vec::new();
    if length >= 0 {
        file.take(length as u64)
            .read_to_end(&mut data)
            .map_err(|e| e.to_string())?;
    } else {
        file.read_to_end(&mut data).map_err(|e| e.to_string())?;
    }
    let client = build_client()?;
    let request = apply_headers(client.put(url), &headers)
        .header(reqwest::header::CONTENT_LENGTH, data.len().to_string());
    let response = request
        .body(data)
        .send()
        .map_err(|e| format!("Upload failed: {e}"))?;
    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().unwrap_or_default();
        let body: String = body.chars().take(300).collect();
        return Err(format!(
            "Storage rejected the upload (HTTP {}){}",
            status,
            if body.is_empty() {
                String::new()
            } else {
                format!(": {body}")
            }
        ));
    }
    Ok(())
}

fn pdf_page_count(pdf: &Path) -> Result<u32, String> {
    let output = Command::new("pdfinfo")
        .arg(pdf)
        .output()
        .map_err(|e| format!("PDF viewer requires poppler-utils (pdfinfo/pdftoppm): {e}"))?;
    if !output.status.success() {
        return Err("This PDF is password-protected or cannot be opened".to_string());
    }
    let text = String::from_utf8_lossy(&output.stdout);
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("Pages:") {
            if let Ok(count) = rest.trim().parse::<u32>() {
                if count > 0 {
                    return Ok(count);
                }
            }
        }
    }
    Err("Could not determine PDF page count".to_string())
}

fn render_pdf_jpeg(pdf: &Path, page: u32, width: u32) -> Result<Vec<u8>, String> {
    let scale = width.max(200).min(2400);
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let prefix = std::env::temp_dir().join(format!("ulises-pdf-{}-{stamp}", std::process::id()));
    let output = Command::new("pdftoppm")
        .arg("-f")
        .arg(page.to_string())
        .arg("-l")
        .arg(page.to_string())
        .arg("-jpeg")
        .arg("-scale-to")
        .arg(scale.to_string())
        .arg("-singlefile")
        .arg(pdf)
        .arg(&prefix)
        .output()
        .map_err(|e| format!("PDF viewer requires poppler-utils (pdftoppm): {e}"))?;
    if !output.status.success() {
        return Err(format!(
            "Could not render PDF page: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    let jpg = prefix.with_extension("jpg");
    let bytes = fs::read(&jpg).map_err(|e| format!("Could not read rendered PDF page: {e}"))?;
    let _ = fs::remove_file(&jpg);
    Ok(bytes)
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

fn resolve_appimage_path() -> Option<PathBuf> {
    for key in ["APPIMAGE", "ARGV0"] {
        if let Ok(value) = std::env::var(key) {
            if value.is_empty() {
                continue;
            }
            let path = PathBuf::from(value);
            if key == "ARGV0" && !path.to_string_lossy().ends_with(".AppImage") {
                continue;
            }
            if path.is_file() {
                return Some(fs::canonicalize(&path).unwrap_or(path));
            }
        }
    }
    None
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInstallResult {
    path: String,
    bytes: u64,
}

fn emit_update_progress(app: &tauri::AppHandle, phase: &str, downloaded: u64, total: Option<u64>) {
    let _ = app.emit(
        "desktop-update-progress",
        serde_json::json!({
            "phase": phase,
            "downloaded": downloaded,
            "total": total,
        }),
    );
}

fn install_appimage_blocking(
    app: &tauri::AppHandle,
    url: &str,
) -> Result<UpdateInstallResult, String> {
    if !url.starts_with("https://") {
        return Err("Update URL must use HTTPS".to_string());
    }
    let target = resolve_appimage_path().ok_or_else(|| {
        "Auto-install is only available when running from an AppImage".to_string()
    })?;
    let parent = target
        .parent()
        .ok_or_else(|| "Invalid AppImage path".to_string())?
        .to_path_buf();
    let file_name = target
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "Invalid AppImage filename".to_string())?
        .to_string();
    let pid = std::process::id();
    let temp_path = parent.join(format!(".{file_name}.update-{pid}.tmp"));
    let backup_path = parent.join(format!(".{file_name}.backup-{pid}"));

    let result = (|| -> Result<UpdateInstallResult, String> {
        let client = reqwest::blocking::Client::builder()
            .user_agent(format!("Ulises-Desktop-Updater/{}", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(30))
            .timeout(Duration::from_secs(600))
            .redirect(reqwest::redirect::Policy::limited(10))
            .build()
            .map_err(|e| format!("Could not create HTTP client: {e}"))?;
        let mut response = client
            .get(url)
            .send()
            .map_err(|e| format!("Could not download update: {e}"))?;
        if !response.status().is_success() {
            return Err(format!(
                "Update download failed (HTTP {})",
                response.status()
            ));
        }
        let total = response.content_length();
        emit_update_progress(app, "downloading", 0, total);

        let mut output =
            File::create(&temp_path).map_err(|e| format!("Could not create update file: {e}"))?;
        let mut downloaded: u64 = 0;
        let mut buffer = [0u8; 64 * 1024];
        let mut last_emit = Instant::now();
        loop {
            let read = response
                .read(&mut buffer)
                .map_err(|e| format!("Could not read update download: {e}"))?;
            if read == 0 {
                break;
            }
            output
                .write_all(&buffer[..read])
                .map_err(|e| format!("Could not write update file: {e}"))?;
            downloaded += read as u64;
            if last_emit.elapsed() >= Duration::from_millis(150) {
                emit_update_progress(app, "downloading", downloaded, total);
                last_emit = Instant::now();
            }
        }
        output
            .flush()
            .map_err(|e| format!("Could not flush update file: {e}"))?;
        output
            .sync_all()
            .map_err(|e| format!("Could not sync update file: {e}"))?;
        drop(output);

        if downloaded < 1_000_000 {
            return Err("Downloaded update file is too small".to_string());
        }
        let mut header = [0u8; 4];
        File::open(&temp_path)
            .and_then(|mut file| file.read_exact(&mut header))
            .map_err(|e| format!("Could not verify update file: {e}"))?;
        if &header != b"\x7fELF" {
            return Err("Downloaded file is not a valid AppImage".to_string());
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&temp_path, fs::Permissions::from_mode(0o755))
                .map_err(|e| format!("Could not make update executable: {e}"))?;
        }

        emit_update_progress(app, "installing", downloaded, total);
        let _ = fs::remove_file(&backup_path);
        fs::rename(&target, &backup_path)
            .map_err(|e| format!("Could not prepare AppImage replacement: {e}"))?;
        if let Err(error) = fs::rename(&temp_path, &target) {
            let _ = fs::rename(&backup_path, &target);
            return Err(format!("Could not install AppImage update: {error}"));
        }
        let _ = fs::remove_file(&backup_path);
        emit_update_progress(app, "done", downloaded, total);
        Ok(UpdateInstallResult {
            path: target.to_string_lossy().to_string(),
            bytes: downloaded,
        })
    })();

    if result.is_err() {
        let _ = fs::remove_file(&temp_path);
    }
    result
}

#[tauri::command]
async fn install_desktop_update(
    app: tauri::AppHandle,
    url: String,
) -> Result<UpdateInstallResult, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || install_appimage_blocking(&handle, &url))
        .await
        .map_err(|e| format!("Update task failed: {e}"))?
}

#[tauri::command]
fn restart_desktop_app(app: tauri::AppHandle) -> Result<(), String> {
    let target = resolve_appimage_path()
        .ok_or_else(|| "Not running from an AppImage".to_string())?;
    Command::new(&target)
        .env_remove("APPIMAGE")
        .env_remove("APPDIR")
        .env_remove("ARGV0")
        .env_remove("OWD")
        .env_remove("LD_LIBRARY_PATH")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| format!("Could not restart app: {e}"))?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    open_url(&url)
}

#[tauri::command]
async fn save_blob_to_downloads(name: String, data_base64: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(data_base64.as_bytes())
            .map_err(|e| format!("Invalid file data: {e}"))?;
        let home = home_dir();
        let downloads = home.join("Downloads");
        let dir = if downloads.is_dir() { downloads } else { home };
        let safe_name = safe_segment(&name, "download");
        let target = unique_path(&dir, &safe_name);
        fs::write(&target, bytes).map_err(|e| format!("Could not save file: {e}"))?;
        Ok(target.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn local_get_all_files_access() -> GrantedResult {
    GrantedResult { granted: true }
}

#[tauri::command]
fn local_request_all_files_access() -> GrantedResult {
    GrantedResult { granted: true }
}

#[tauri::command]
fn local_list_roots() -> Result<RootsResult, String> {
    let home = home_dir();
    let mut roots = vec![Root {
        uri: uri_from_path(&home),
        name: "Home".to_string(),
    }];
    #[cfg(not(target_os = "windows"))]
    {
        let root = PathBuf::from("/");
        if home != root {
            roots.push(Root {
                uri: uri_from_path(&root),
                name: "Computer".to_string(),
            });
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(root) = home.ancestors().last() {
            if root != home.as_path() {
                roots.push(Root {
                    uri: uri_from_path(root),
                    name: "Computer".to_string(),
                });
            }
        }
    }
    Ok(RootsResult { roots })
}

#[tauri::command]
fn local_list(uri: String) -> Result<EntriesResult, String> {
    let dir = path_from_uri(&uri)?;
    if !dir.exists() || !dir.is_dir() {
        return Err("This folder is no longer available".to_string());
    }
    let mut entries: Vec<Entry> = Vec::new();
    for entry in fs::read_dir(&dir).map_err(|e| format!("Could not read folder: {e}"))? {
        if let Ok(entry) = entry {
            if let Ok(item) = entry_from_path(&entry.path()) {
                entries.push(item);
            }
        }
    }
    entries.sort_by(|a, b| match (a.is_directory, b.is_directory) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });
    Ok(EntriesResult { entries })
}

#[tauri::command]
fn local_create_folder(parent_uri: String, name: String) -> Result<Entry, String> {
    if !valid_name(&name) {
        return Err("Invalid folder name".to_string());
    }
    let parent = path_from_uri(&parent_uri)?;
    if !parent.is_dir() {
        return Err("Parent folder is not available".to_string());
    }
    let target = parent.join(name.trim());
    if target.exists() {
        return Err("An item with that name already exists".to_string());
    }
    fs::create_dir(&target).map_err(|e| format!("Could not create folder: {e}"))?;
    entry_from_path(&target)
}

#[tauri::command]
fn local_rename(uri: String, new_name: String) -> Result<Entry, String> {
    if !valid_name(&new_name) {
        return Err("Invalid name".to_string());
    }
    let source = path_from_uri(&uri)?;
    if !source.exists() {
        return Err("Item is no longer available".to_string());
    }
    let parent = source
        .parent()
        .ok_or_else(|| "Cannot rename this item".to_string())?;
    let target = parent.join(new_name.trim());
    if target.exists() && target != source {
        return Err("An item with that name already exists".to_string());
    }
    if source != target {
        fs::rename(&source, &target).map_err(|e| format!("Could not rename: {e}"))?;
    }
    entry_from_path(&target)
}

#[tauri::command]
fn local_delete(uri: String) -> Result<(), String> {
    let path = path_from_uri(&uri)?;
    delete_recursive(&path)
}

#[tauri::command]
fn local_copy_entry(uri: String, dest_parent_uri: String) -> Result<Entry, String> {
    let source = path_from_uri(&uri)?;
    if !source.exists() {
        return Err("Item is no longer available".to_string());
    }
    let parent = path_from_uri(&dest_parent_uri)?;
    if !parent.is_dir() {
        return Err("Destination folder is not available".to_string());
    }
    if source.is_dir() && is_same_or_inside(&source, &parent) {
        return Err("Cannot copy a folder into itself or a subfolder".to_string());
    }
    let name = source
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "item".to_string());
    let target = unique_path(&parent, &name);
    copy_recursive(&source, &target)?;
    entry_from_path(&target)
}

#[tauri::command]
fn local_move_entry(uri: String, dest_parent_uri: String) -> Result<Entry, String> {
    let source = path_from_uri(&uri)?;
    if !source.exists() {
        return Err("Item is no longer available".to_string());
    }
    let parent = path_from_uri(&dest_parent_uri)?;
    if !parent.is_dir() {
        return Err("Destination folder is not available".to_string());
    }
    if source.is_dir() && is_same_or_inside(&source, &parent) {
        return Err("Cannot move a folder into itself or a subfolder".to_string());
    }
    if let Some(source_parent) = source.parent() {
        if source_parent == parent.as_path() {
            return entry_from_path(&source);
        }
    }
    let name = source
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "item".to_string());
    let target = unique_path(&parent, &name);
    if fs::rename(&source, &target).is_err() {
        copy_recursive(&source, &target)?;
        delete_recursive(&source)?;
    }
    entry_from_path(&target)
}

#[tauri::command]
fn local_share_files(uris: Vec<String>) -> Result<(), String> {
    let first = uris
        .first()
        .ok_or_else(|| "Select at least one file to share".to_string())?;
    let path = path_from_uri(first)?;
    open_path(&path)
}

#[tauri::command]
fn local_open_file(uri: String, _mime_type: Option<String>) -> Result<(), String> {
    let path = path_from_uri(&uri)?;
    if !path.exists() {
        return Err("File is not available".to_string());
    }
    open_path(&path)
}

#[tauri::command]
fn local_search(root_uri: String, query: String) -> Result<EntriesResult, String> {
    let root = path_from_uri(&root_uri)?;
    if !root.is_dir() {
        return Err("Search folder is not available".to_string());
    }
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(EntriesResult { entries: Vec::new() });
    }
    let mut queue = VecDeque::new();
    queue.push_back(root);
    let mut visited = 0usize;
    let mut results: Vec<Entry> = Vec::new();
    while let Some(dir) = queue.pop_front() {
        if results.len() >= 200 || visited >= 3000 {
            break;
        }
        visited += 1;
        let Ok(children) = fs::read_dir(&dir) else {
            continue;
        };
        for child in children.flatten() {
            let path = child.path();
            let name = child.file_name().to_string_lossy().to_string();
            if name.to_lowercase() == needle {
                if let Ok(entry) = entry_from_path(&path) {
                    results.push(entry);
                    if results.len() >= 200 {
                        break;
                    }
                }
            }
            if path.is_dir() && !name.starts_with('.') {
                queue.push_back(path);
            }
        }
    }
    Ok(EntriesResult { entries: results })
}

fn add_to_zip(
    zip: &mut zip::ZipWriter<File>,
    path: &Path,
    entry_name: &str,
    options: zip::write::FileOptions,
) -> Result<(), String> {
    if path.is_dir() {
        let dir_name = if entry_name.ends_with('/') {
            entry_name.to_string()
        } else {
            format!("{entry_name}/")
        };
        zip.add_directory(&dir_name, options)
            .map_err(|e| e.to_string())?;
        if let Ok(children) = fs::read_dir(path) {
            for child in children.flatten() {
                let child_name = child.file_name().to_string_lossy().to_string();
                add_to_zip(
                    zip,
                    &child.path(),
                    &format!("{entry_name}/{child_name}"),
                    options,
                )?;
            }
        }
        return Ok(());
    }
    zip.start_file(entry_name, options)
        .map_err(|e| e.to_string())?;
    let mut file = File::open(path).map_err(|e| e.to_string())?;
    std::io::copy(&mut file, zip).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn local_create_zip(
    uris: Vec<String>,
    parent_uri: String,
    name: Option<String>,
) -> Result<Entry, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Entry, String> {
        let parent = path_from_uri(&parent_uri)?;
        if !parent.is_dir() {
            return Err("Destination folder is not available".to_string());
        }
        let mut zip_name = name
            .unwrap_or_else(|| "archive.zip".to_string())
            .trim()
            .to_string();
        if zip_name.is_empty() {
            zip_name = "archive.zip".to_string();
        }
        if !zip_name.to_lowercase().ends_with(".zip") {
            zip_name.push_str(".zip");
        }
        let target = unique_path(&parent, &zip_name);
        let file = File::create(&target).map_err(|e| format!("Could not create ZIP: {e}"))?;
        let mut writer = zip::ZipWriter::new(file);
        let options = zip::write::FileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        for uri in uris {
            let source = path_from_uri(&uri)?;
            if !source.exists() {
                continue;
            }
            let entry_name = source
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "item".to_string());
            add_to_zip(&mut writer, &source, &entry_name, options)?;
        }
        writer.finish().map_err(|e| e.to_string())?;
        entry_from_path(&target)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn local_extract_zip(uri: String, parent_uri: String) -> Result<Entry, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Entry, String> {
        let zip_path = path_from_uri(&uri)?;
        let parent = path_from_uri(&parent_uri)?;
        if !zip_path.is_file() {
            return Err("ZIP file not found".to_string());
        }
        if !parent.is_dir() {
            return Err("Destination folder is not available".to_string());
        }
        let base = zip_path
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "archive".to_string());
        let destination = unique_path(&parent, &base);
        fs::create_dir_all(&destination).map_err(|e| e.to_string())?;
        let file = File::open(&zip_path).map_err(|e| e.to_string())?;
        let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("Invalid ZIP: {e}"))?;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            let Some(relative) = entry.enclosed_name() else {
                continue;
            };
            let out_path = destination.join(relative);
            if !out_path.starts_with(&destination) {
                return Err("Invalid ZIP entry".to_string());
            }
            if entry.is_dir() {
                fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
            } else {
                if let Some(parent_dir) = out_path.parent() {
                    fs::create_dir_all(parent_dir).map_err(|e| e.to_string())?;
                }
                let mut out_file = File::create(&out_path).map_err(|e| e.to_string())?;
                std::io::copy(&mut entry, &mut out_file).map_err(|e| e.to_string())?;
            }
        }
        entry_from_path(&destination)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn local_upload_to_url(
    uri: String,
    url: String,
    headers: Option<HashMap<String, String>>,
    offset: Option<i64>,
    length: Option<i64>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        upload_blocking(
            &uri,
            &url,
            headers,
            offset.unwrap_or(0),
            length.unwrap_or(-1),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn local_download_to_folder(
    url: String,
    headers: Option<HashMap<String, String>>,
    parent_uri: String,
    name: String,
    _mime_type: Option<String>,
) -> Result<Entry, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<Entry, String> {
        let parent = path_from_uri(&parent_uri)?;
        if !parent.is_dir() {
            return Err("Destination folder is not available".to_string());
        }
        let target = unique_path(&parent, &name);
        if let Err(err) = download_to_file(&url, headers, &target) {
            let _ = fs::remove_file(&target);
            return Err(format!("Could not save file to device: {err}"));
        }
        entry_from_path(&target)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn local_save_download_to_offline(
    app: tauri::AppHandle,
    url: String,
    file_id: String,
    name: String,
    headers: Option<HashMap<String, String>>,
) -> Result<SavedFile, String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not resolve app data dir: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || -> Result<SavedFile, String> {
        let safe_id = safe_segment(&file_id, "file");
        let safe_name = safe_segment(&name, "download");
        let dir = data_dir.join("offline/files").join(&safe_id);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let target = dir.join(&safe_name);
        if !target.exists() || fs::metadata(&target).map(|m| m.len()).unwrap_or(0) == 0 {
            let temp = dir.join(format!("{safe_name}.tmp"));
            let _ = fs::remove_file(&temp);
            download_to_file(&url, headers, &temp)?;
            let _ = fs::remove_file(&target);
            fs::rename(&temp, &target).map_err(|e| e.to_string())?;
        }
        let size = fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
        Ok(SavedFile {
            local_uri: uri_from_path(&target),
            size,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn local_delete_offline_file(app: tauri::AppHandle, uri: String) -> Result<(), String> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Could not resolve app data dir: {e}"))?;
    let offline_root = data_dir.join("offline");
    let path = path_from_uri(&uri)?;
    if !path.starts_with(&offline_root) {
        return Err("Not an offline cache file".to_string());
    }
    if path.exists() {
        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn local_save_download_to_cache(
    app: tauri::AppHandle,
    url: String,
    cache_key: String,
    name: String,
    headers: Option<HashMap<String, String>>,
) -> Result<SavedFile, String> {
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("Could not resolve app cache dir: {e}"))?;
    tauri::async_runtime::spawn_blocking(move || -> Result<SavedFile, String> {
        let safe_key = safe_segment(&cache_key, "share");
        let safe_name = safe_segment(&name, "download");
        let dir = cache_dir.join("share").join(&safe_key);
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let target = dir.join(&safe_name);
        if !target.exists() || fs::metadata(&target).map(|m| m.len()).unwrap_or(0) == 0 {
            let temp = dir.join(format!("{safe_name}.tmp"));
            let _ = fs::remove_file(&temp);
            download_to_file(&url, headers, &temp)?;
            let _ = fs::remove_file(&target);
            fs::rename(&temp, &target).map_err(|e| e.to_string())?;
        }
        let size = fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
        Ok(SavedFile {
            local_uri: uri_from_path(&target),
            size,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

fn pdf_cache_path(app: &tauri::AppHandle, cache_key: &str) -> Result<PathBuf, String> {
    let cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|e| format!("Could not resolve app cache dir: {e}"))?;
    let dir = cache_dir.join("pdf");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{}.pdf", safe_segment(cache_key, "document"))))
}

#[tauri::command]
async fn local_open_pdf_preview(
    app: tauri::AppHandle,
    url: Option<String>,
    uri: Option<String>,
    cache_key: String,
    headers: Option<HashMap<String, String>>,
) -> Result<PdfOpen, String> {
    let cache_path = pdf_cache_path(&app, &cache_key)?;
    tauri::async_runtime::spawn_blocking(move || -> Result<PdfOpen, String> {
        let needs_download = !cache_path.exists()
            || fs::metadata(&cache_path).map(|m| m.len()).unwrap_or(0) == 0;
        if needs_download {
            let temp = cache_path.with_extension("pdf.tmp");
            let _ = fs::remove_file(&temp);
            if let Some(local_uri) = uri {
                let source = path_from_uri(&local_uri)?;
                if !source.is_file() {
                    return Err("Local PDF not found".to_string());
                }
                fs::copy(&source, &temp).map_err(|e| e.to_string())?;
            } else if let Some(remote_url) = url {
                download_to_file(&remote_url, headers, &temp)?;
            } else {
                return Err("No PDF source provided".to_string());
            }
            let _ = fs::remove_file(&cache_path);
            fs::rename(&temp, &cache_path).map_err(|e| e.to_string())?;
        }
        let page_count = pdf_page_count(&cache_path)?;
        Ok(PdfOpen { page_count })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn local_render_pdf_page(
    app: tauri::AppHandle,
    cache_key: String,
    page: u32,
    width: u32,
) -> Result<PdfPage, String> {
    let cache_path = pdf_cache_path(&app, &cache_key)?;
    tauri::async_runtime::spawn_blocking(move || -> Result<PdfPage, String> {
        if !cache_path.exists() {
            return Err("PDF is not loaded".to_string());
        }
        let page_count = pdf_page_count(&cache_path)?;
        if page >= page_count {
            return Err("Invalid PDF page".to_string());
        }
        let bytes = render_pdf_jpeg(&cache_path, page + 1, width)?;
        let image_base64 = base64::engine::general_purpose::STANDARD.encode(bytes);
        Ok(PdfPage {
            image_base64,
            width,
            height: 0,
            page_count,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn local_resolve_external_path(uri: String) -> ExternalPath {
    match path_from_uri(&uri) {
        Ok(path) => ExternalPath {
            path: path.to_string_lossy().to_string(),
            exists: path.exists(),
            is_directory: path.is_dir(),
        },
        Err(_) => ExternalPath {
            path: String::new(),
            exists: false,
            is_directory: false,
        },
    }
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            app_version,
            install_desktop_update,
            restart_desktop_app,
            open_external_url,
            save_blob_to_downloads,
            local_get_all_files_access,
            local_request_all_files_access,
            local_list_roots,
            local_list,
            local_create_folder,
            local_rename,
            local_delete,
            local_copy_entry,
            local_move_entry,
            local_share_files,
            local_open_file,
            local_search,
            local_create_zip,
            local_extract_zip,
            local_upload_to_url,
            local_download_to_folder,
            local_save_download_to_offline,
            local_delete_offline_file,
            local_save_download_to_cache,
            local_open_pdf_preview,
            local_render_pdf_page,
            local_resolve_external_path,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ulises desktop");
}
