use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::Value;

const LATEST_RELEASE_API: &str = "https://api.github.com/repos/MOHY-Li/submarine/releases/latest";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_url: String,
    pub notes: String,
    pub asset_url: Option<String>,
    pub asset_name: Option<String>,
    pub checksum_url: Option<String>,
    pub published_at: String,
    pub can_self_update: bool,
}

pub fn parse_semver(input: &str) -> Option<(u64, u64, u64)> {
    let clean = input.trim().trim_start_matches(['v', 'V']);
    let core = clean.split(['-', '+']).next()?;
    let mut parts = core.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    match (parse_semver(current), parse_semver(latest)) {
        (Some(cur), Some(lat)) => lat > cur,
        _ => false,
    }
}

pub fn platform_asset_suffix() -> &'static str {
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    {
        "macos-arm64.tar.gz"
    }
    #[cfg(all(target_os = "macos", target_arch = "x86_64"))]
    {
        "macos-x64.tar.gz"
    }
    #[cfg(all(target_os = "windows", target_arch = "x86_64"))]
    {
        "windows-x64.exe"
    }
    #[cfg(all(target_os = "linux", target_arch = "x86_64"))]
    {
        "linux-x64.AppImage"
    }
    #[cfg(not(any(
        all(target_os = "macos", target_arch = "aarch64"),
        all(target_os = "macos", target_arch = "x86_64"),
        all(target_os = "windows", target_arch = "x86_64"),
        all(target_os = "linux", target_arch = "x86_64"),
    )))]
    {
        ""
    }
}

fn silent_command(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

#[cfg(any(target_os = "windows", test))]
pub fn parse_certutil_sha256(output: &str) -> Option<String> {
    for line in output.lines() {
        let compact: String = line.chars().filter(|c| !c.is_whitespace()).collect();
        if compact.len() == 64 && compact.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Some(compact.to_ascii_lowercase());
        }
    }
    None
}

pub fn is_trusted_release_url(url: &str) -> bool {
    url.starts_with("https://github.com/MOHY-Li/submarine/")
        || url.starts_with("https://objects.githubusercontent.com/")
        || url.starts_with("https://release-assets.githubusercontent.com/")
}

pub fn parse_release_json(
    current_version: &str,
    json_str: &str,
    expected_suffix: &str,
) -> Result<UpdateInfo, String> {
    let v: Value =
        serde_json::from_str(json_str).map_err(|e| format!("解析 Release 数据失败: {e}"))?;

    if let Some(msg) = v.get("message").and_then(|m| m.as_str()) {
        if msg.contains("Not Found") {
            return Err("GitHub 暂未发布正式 Release 版本".to_string());
        }
        return Err(format!("GitHub API 返回错误: {msg}"));
    }

    let tag = v
        .get("tag_name")
        .and_then(|s| s.as_str())
        .ok_or_else(|| "Release 缺少版本号标签".to_string())?;
    let latest_version = tag.trim().trim_start_matches(['v', 'V']).to_string();
    let has_update = is_newer_version(current_version, &latest_version);

    let release_url = v
        .get("html_url")
        .and_then(|s| s.as_str())
        .unwrap_or("https://github.com/MOHY-Li/submarine/releases")
        .to_string();
    let notes = v
        .get("body")
        .and_then(|s| s.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let published_at = v
        .get("published_at")
        .and_then(|s| s.as_str())
        .unwrap_or("")
        .to_string();

    let mut asset_url = None;
    let mut asset_name = None;
    let mut checksum_url = None;

    if let Some(assets) = v.get("assets").and_then(|a| a.as_array()) {
        for asset in assets {
            let name = asset.get("name").and_then(|s| s.as_str()).unwrap_or("");
            let dl = asset
                .get("browser_download_url")
                .and_then(|s| s.as_str())
                .unwrap_or("");
            if dl.is_empty() || !is_trusted_release_url(dl) {
                continue;
            }
            if !expected_suffix.is_empty() && name.ends_with(expected_suffix) {
                asset_name = Some(name.to_string());
                asset_url = Some(dl.to_string());
            } else if name == "SHA256SUMS.txt" {
                checksum_url = Some(dl.to_string());
            }
        }
    }

    let can_self_update = asset_url.is_some()
        && ((cfg!(target_os = "macos") && expected_suffix.ends_with(".tar.gz"))
            || (cfg!(target_os = "windows") && expected_suffix.ends_with(".exe")));

    Ok(UpdateInfo {
        current_version: current_version.to_string(),
        latest_version,
        has_update,
        release_url,
        notes,
        asset_url,
        asset_name,
        checksum_url,
        published_at,
        can_self_update,
    })
}

pub fn parse_sha256_for_asset(sums_text: &str, asset_name: &str) -> Option<String> {
    for line in sums_text.lines() {
        let mut parts = line.split_whitespace();
        let Some(hash) = parts.next() else { continue };
        let Some(raw_name) = parts.next() else { continue };
        let clean_name = raw_name.trim_start_matches('*').trim_start_matches("./");
        if clean_name == asset_name
            && hash.len() == 64
            && hash.bytes().all(|b| b.is_ascii_hexdigit())
        {
            return Some(hash.to_ascii_lowercase());
        }
    }
    None
}

pub fn check_latest_release(current_version: &str) -> Result<UpdateInfo, String> {
    let ua = format!("Submarine/{current_version}");
    #[cfg(target_os = "windows")]
    let curl_bin = "curl.exe";
    #[cfg(not(target_os = "windows"))]
    let curl_bin = "curl";

    let output = silent_command(curl_bin)
        .args([
            "-sSL",
            "--max-time",
            "10",
            "-H",
            "Accept: application/vnd.github+json",
            "-H",
            &format!("User-Agent: {ua}"),
            LATEST_RELEASE_API,
        ])
        .output()
        .map_err(|e| format!("无法调用 curl 检查更新: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("网络请求失败: {}", stderr.trim()));
    }
    let body = String::from_utf8_lossy(&output.stdout);
    parse_release_json(current_version, &body, platform_asset_suffix())
}

pub fn open_external_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !lower.starts_with("https://")
        && !lower.starts_with("http://")
        && !lower.starts_with("mailto:")
    {
        return Err("仅允许打开 HTTP/HTTPS 或 mailto 链接".to_string());
    }
    if trimmed.chars().any(|c| c.is_control() || c == '"') {
        return Err("链接包含非法字符".to_string());
    }
    #[cfg(target_os = "macos")]
    let status = Command::new("open").arg(trimmed).status();
    #[cfg(target_os = "linux")]
    let status = Command::new("xdg-open").arg(trimmed).status();
    #[cfg(target_os = "windows")]
    let status = {
        // Escape cmd metacharacters or avoid shell parsing via rundll32 url.dll,FileProtocolHandler.
        silent_command("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .status()
    };

    status
        .map_err(|e| format!("打开浏览器失败: {e}"))
        .and_then(|s| {
            if s.success() {
                Ok(())
            } else {
                Err("打开浏览器返回非零状态".to_string())
            }
        })
}

#[cfg(target_os = "macos")]
fn resolve_macos_app_bundle() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        // Expected layout: /Applications/Submarine.app/Contents/MacOS/submarine
        if let Some(app_dir) = exe
            .parent()
            .and_then(Path::parent)
            .and_then(Path::parent)
        {
            if app_dir.extension().and_then(|e| e.to_str()) == Some("app") {
                let s = app_dir.to_string_lossy();
                if s.starts_with("/Applications/") || !s.contains("/target/") {
                    return app_dir.to_path_buf();
                }
            }
        }
    }
    PathBuf::from("/Applications/Submarine.app")
}

#[cfg(target_os = "macos")]
pub fn install_update_blocking(
    asset_url: &str,
    asset_name: &str,
    checksum_url: Option<&str>,
) -> Result<PathBuf, String> {
    if !is_trusted_release_url(asset_url) {
        return Err("拒绝从非官方仓库地址下载更新包".to_string());
    }
    if asset_name.is_empty()
        || asset_name.contains('/')
        || asset_name.contains('\\')
        || asset_name.contains("..")
    {
        return Err("非法更新包文件名".to_string());
    }
    if let Some(sum_url) = checksum_url {
        if !is_trusted_release_url(sum_url) {
            return Err("拒绝从非官方仓库地址下载校验文件".to_string());
        }
    }

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let stage = std::env::temp_dir().join(format!("submarine-update-{stamp}"));
    let extract_dir = stage.join("extract");
    std::fs::create_dir_all(&extract_dir).map_err(|e| format!("创建临时目录失败: {e}"))?;

    let cleanup = |dir: &Path| {
        let _ = std::fs::remove_dir_all(dir);
    };

    let tarball = stage.join(asset_name);
    let dl_status = Command::new("curl")
        .args(["-fsSL", "--max-time", "120", "-o"])
        .arg(&tarball)
        .arg(asset_url)
        .status()
        .map_err(|e| {
            cleanup(&stage);
            format!("下载更新包失败: {e}")
        })?;
    if !dl_status.success() {
        cleanup(&stage);
        return Err("下载更新包失败，请检查网络连接".to_string());
    }

    if let Some(sum_url) = checksum_url {
        let sum_out = Command::new("curl")
            .args(["-fsSL", "--max-time", "15", sum_url])
            .output()
            .map_err(|e| {
                cleanup(&stage);
                format!("下载 SHA256 校验文件失败: {e}")
            })?;
        if !sum_out.status.success() {
            cleanup(&stage);
            return Err("下载 SHA256SUMS.txt 失败，已中止安装".to_string());
        }
        let sums_text = String::from_utf8_lossy(&sum_out.stdout);
        let expected = parse_sha256_for_asset(&sums_text, asset_name).ok_or_else(|| {
            cleanup(&stage);
            format!("SHA256SUMS.txt 中未找到 {asset_name} 的校验值，已中止安装")
        })?;
        let actual_out = Command::new("shasum")
            .args(["-a", "256"])
            .arg(&tarball)
            .output()
            .map_err(|e| {
                cleanup(&stage);
                format!("计算安装包校验和失败: {e}")
            })?;
        if !actual_out.status.success() {
            cleanup(&stage);
            return Err("计算安装包 SHA-256 失败".to_string());
        }
        let actual_line = String::from_utf8_lossy(&actual_out.stdout);
        let actual = actual_line
            .split_whitespace()
            .next()
            .unwrap_or("")
            .to_ascii_lowercase();
        if actual != expected {
            cleanup(&stage);
            return Err("更新包 SHA-256 校验不匹配，已中止安装".to_string());
        }
    }

    let tar_status = Command::new("tar")
        .arg("-xzf")
        .arg(&tarball)
        .arg("-C")
        .arg(&extract_dir)
        .status()
        .map_err(|e| {
            cleanup(&stage);
            format!("解压更新包失败: {e}")
        })?;
    if !tar_status.success() {
        cleanup(&stage);
        return Err("解压更新包失败".to_string());
    }

    let new_app = extract_dir.join("Submarine.app");
    let new_bin = new_app.join("Contents/MacOS/submarine");
    if !new_bin.is_file() {
        cleanup(&stage);
        return Err("更新包结构无效，未找到 Submarine.app".to_string());
    }

    let _ = Command::new("xattr").args(["-cr"]).arg(&new_app).status();
    let verify_ok = Command::new("codesign")
        .args(["-v", "--deep", "--strict"])
        .arg(&new_app)
        .status()
        .is_ok_and(|s| s.success());
    if !verify_ok {
        let _ = Command::new("codesign")
            .args(["--force", "--deep", "--sign", "-"])
            .arg(&new_app)
            .status();
    }

    let target_app = resolve_macos_app_bundle();
    let backup_app = target_app.with_extension("app.updating-bak");
    if backup_app.exists() {
        let _ = std::fs::remove_dir_all(&backup_app);
    }

    let had_old = target_app.exists();
    if had_old {
        if let Err(e) = std::fs::rename(&target_app, &backup_app) {
            cleanup(&stage);
            return Err(format!("无法备份旧版本应用（权限不足或被占用）: {e}"));
        }
    }

    let install_status = Command::new("ditto")
        .arg(&new_app)
        .arg(&target_app)
        .status();

    match install_status {
        Ok(s) if s.success() => {
            if had_old {
                let _ = std::fs::remove_dir_all(&backup_app);
            }
            cleanup(&stage);
            Ok(target_app)
        }
        other => {
            let _ = std::fs::remove_dir_all(&target_app);
            if had_old {
                let _ = std::fs::rename(&backup_app, &target_app);
            }
            cleanup(&stage);
            Err(format!("写入新版应用失败，已自动回滚: {other:?}"))
        }
    }
}

#[cfg(target_os = "windows")]
pub fn install_update_blocking(
    asset_url: &str,
    asset_name: &str,
    checksum_url: Option<&str>,
) -> Result<PathBuf, String> {
    if !is_trusted_release_url(asset_url) {
        return Err("拒绝从非官方仓库地址下载更新包".to_string());
    }
    if asset_name.is_empty()
        || asset_name.contains('/')
        || asset_name.contains('\\')
        || asset_name.contains("..")
        || !asset_name.ends_with(".exe")
    {
        return Err("非法 Windows 更新包文件名".to_string());
    }
    if let Some(sum_url) = checksum_url {
        if !is_trusted_release_url(sum_url) {
            return Err("拒绝从非官方仓库地址下载校验文件".to_string());
        }
    }

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let stage = std::env::temp_dir().join(format!("submarine-update-{stamp}"));
    std::fs::create_dir_all(&stage).map_err(|e| format!("创建临时目录失败: {e}"))?;

    let cleanup = |dir: &Path| {
        let _ = std::fs::remove_dir_all(dir);
    };

    let installer_path = stage.join(asset_name);
    let dl_status = silent_command("curl.exe")
        .args(["-fsSL", "--max-time", "180", "-o"])
        .arg(&installer_path)
        .arg(asset_url)
        .status()
        .map_err(|e| {
            cleanup(&stage);
            format!("下载更新安装包失败: {e}")
        })?;
    if !dl_status.success() {
        cleanup(&stage);
        return Err("下载更新安装包失败，请检查网络连接".to_string());
    }

    if let Some(sum_url) = checksum_url {
        let sum_out = silent_command("curl.exe")
            .args(["-fsSL", "--max-time", "20", sum_url])
            .output()
            .map_err(|e| {
                cleanup(&stage);
                format!("下载 SHA256 校验文件失败: {e}")
            })?;
        if !sum_out.status.success() {
            cleanup(&stage);
            return Err("下载 SHA256SUMS.txt 失败，已中止安装".to_string());
        }
        let sums_text = String::from_utf8_lossy(&sum_out.stdout);
        let expected = parse_sha256_for_asset(&sums_text, asset_name).ok_or_else(|| {
            cleanup(&stage);
            format!("SHA256SUMS.txt 中未找到 {asset_name} 的校验值，已中止安装")
        })?;

        let hash_out = silent_command("certutil")
            .args(["-hashfile"])
            .arg(&installer_path)
            .arg("SHA256")
            .output()
            .map_err(|e| {
                cleanup(&stage);
                format!("计算安装包校验和失败: {e}")
            })?;
        if !hash_out.status.success() {
            cleanup(&stage);
            return Err("计算安装包 SHA-256 失败".to_string());
        }
        let hash_text = String::from_utf8_lossy(&hash_out.stdout);
        let actual = parse_certutil_sha256(&hash_text).ok_or_else(|| {
            cleanup(&stage);
            "无法解析安装包 SHA-256 校验输出".to_string()
        })?;
        if actual != expected {
            cleanup(&stage);
            return Err("更新安装包 SHA-256 校验不匹配，已中止安装".to_string());
        }
    }

    Ok(installer_path)
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
pub fn install_update_blocking(
    _asset_url: &str,
    _asset_name: &str,
    _checksum_url: Option<&str>,
) -> Result<PathBuf, String> {
    Err("当前平台暂不支持应用内自动替换，请前往 GitHub Release 下载安装包".to_string())
}

#[cfg(target_os = "macos")]
pub fn schedule_macos_relaunch(app_bundle: &Path) {
    let pid = std::process::id();
    let quoted = app_bundle.to_string_lossy().replace('\'', "'\\''");
    let script = format!(
        "i=0; while kill -0 {pid} 2>/dev/null && [ $i -lt 50 ]; do sleep 0.1; i=$((i+1)); done; sleep 0.2; open -a '{quoted}'"
    );
    let _ = Command::new("sh").args(["-c", &script]).spawn();
}

#[cfg(target_os = "windows")]
pub fn schedule_windows_relaunch(installer_path: &Path) {
    let pid = std::process::id();
    let stage = installer_path
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(std::env::temp_dir);
    let current_exe = std::env::current_exe().unwrap_or_default();
    let installer = installer_path.to_string_lossy().replace('"', "");
    let exe_str = current_exe.to_string_lossy().replace('"', "");
    let stage_str = stage.to_string_lossy().replace('"', "");
    let bat_path = stage.join("run-update.cmd");

    let script = format!(
        "@echo off\r\n\
         setlocal\r\n\
         for /L %%i in (1,1,30) do (\r\n\
           tasklist /FI \"PID eq {pid}\" 2>NUL | find /I \"{pid}\" >NUL || goto :run_install\r\n\
           ping -n 2 127.0.0.1 >NUL\r\n\
         )\r\n\
         :run_install\r\n\
         \"{installer}\" /S\r\n\
         if exist \"{exe_str}\" start \"\" \"{exe_str}\"\r\n\
         cd /d \"%TEMP%\"\r\n\
         rmdir /s /q \"{stage_str}\" 2>NUL\r\n"
    );

    if std::fs::write(&bat_path, script).is_ok() {
        let _ = silent_command("cmd")
            .args(["/C"])
            .arg(&bat_path)
            .spawn();
    } else {
        let _ = Command::new(installer_path).arg("/S").spawn();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer_version("0.2.0", "0.2.1"));
        assert!(is_newer_version("0.2.0", "v0.3.0"));
        assert!(is_newer_version("0.9.9", "1.0.0"));
        assert!(!is_newer_version("0.2.0", "0.2.0"));
        assert!(!is_newer_version("0.2.1", "0.2.0"));
        assert!(!is_newer_version("1.0.0", "0.9.9"));
    }

    #[test]
    fn parse_release_json_matches_platform_asset_and_checksum() {
        let sample = r###"{
          "tag_name": "v0.3.0",
          "html_url": "https://github.com/MOHY-Li/submarine/releases/tag/v0.3.0",
          "body": "## 更新内容\n- 声呐跨文件搜索",
          "published_at": "2026-12-03T13:00:00Z",
          "assets": [
            {
              "name": "Submarine-v0.3.0-macos-arm64.tar.gz",
              "browser_download_url": "https://github.com/MOHY-Li/submarine/releases/download/v0.3.0/Submarine-v0.3.0-macos-arm64.tar.gz"
            },
            {
              "name": "SHA256SUMS.txt",
              "browser_download_url": "https://github.com/MOHY-Li/submarine/releases/download/v0.3.0/SHA256SUMS.txt"
            }
          ]
        }"###;
        let info = parse_release_json("0.2.0", sample, "macos-arm64.tar.gz").unwrap();
        assert!(info.has_update);
        assert_eq!(info.latest_version, "0.3.0");
        assert_eq!(
            info.asset_name.as_deref(),
            Some("Submarine-v0.3.0-macos-arm64.tar.gz")
        );
        assert!(info.checksum_url.is_some());
    }

    #[test]
    fn parse_sha256_extracts_exact_asset_hash() {
        let hash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let text = format!("{hash}  Submarine-v0.3.0-macos-arm64.tar.gz\n");
        assert_eq!(
            parse_sha256_for_asset(&text, "Submarine-v0.3.0-macos-arm64.tar.gz").as_deref(),
            Some(hash)
        );
        assert!(parse_sha256_for_asset(&text, "other.tar.gz").is_none());
    }

    #[test]
    fn untrusted_download_url_is_rejected() {
        assert!(is_trusted_release_url(
            "https://github.com/MOHY-Li/submarine/releases/download/v0.2.0/a.tar.gz"
        ));
        assert!(!is_trusted_release_url("https://evil.example.com/a.tar.gz"));
    }

    #[test]
    fn parse_certutil_sha256_handles_english_and_chinese_output() {
        let hash = "aec99bfe66108e656774c787a46ece8e867f9d80102066cda2c18e2c746b91de";
        let en = format!(
            "SHA256 hash of C:\\Temp\\Submarine-v0.2.2-windows-x64.exe:\r\n{hash}\r\nCertUtil: -hashfile command completed successfully.\r\n"
        );
        assert_eq!(parse_certutil_sha256(&en).as_deref(), Some(hash));

        let zh = "C:\\Temp\\Submarine.exe 的 SHA256 哈希:\r\nAE C9 9B FE 66 10 8E 65 67 74 C7 87 A4 6E CE 8E 86 7F 9D 80 10 20 66 CD A2 C1 8E 2C 74 6B 91 DE\r\nCertUtil: -hashfile 命令成功完成。\r\n";
        assert_eq!(parse_certutil_sha256(zh).as_deref(), Some(hash));
    }
}
