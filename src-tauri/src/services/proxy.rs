use std::io::{Read, Write};
use std::net::{TcpStream as StdTcpStream, ToSocketAddrs};
use std::time::Duration;

use base64::Engine as _;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use crate::errors::{AppError, Result};
use crate::protocols::shared::desktop::{DesktopProxyOptions, DesktopProxyType};

pub fn build_proxy_options(
    proxy_type: &str,
    proxy_host: &str,
    proxy_port: u16,
    proxy_username: Option<String>,
    proxy_password: Option<String>,
) -> Option<DesktopProxyOptions> {
    let proxy_type = DesktopProxyType::from_config(proxy_type)?;
    let host = proxy_host.trim();
    if host.is_empty() {
        return None;
    }

    Some(DesktopProxyOptions {
        proxy_type,
        host: host.to_string(),
        port: if proxy_port == 0 { 1080 } else { proxy_port },
        username: proxy_username.and_then(non_empty_secret),
        password: proxy_password.and_then(non_empty_secret),
    })
}

pub fn format_proxy_authority(target_host: &str, target_port: u16) -> String {
    if target_host.contains(':') && !target_host.starts_with('[') {
        format!("[{target_host}]:{target_port}")
    } else {
        format!("{target_host}:{target_port}")
    }
}

pub fn socks5_reply_message(code: u8) -> &'static str {
    match code {
        0x01 => "general SOCKS server failure",
        0x02 => "connection not allowed by ruleset",
        0x03 => "network unreachable",
        0x04 => "host unreachable",
        0x05 => "connection refused by destination host",
        0x06 => "TTL expired",
        0x07 => "command not supported",
        0x08 => "address type not supported",
        _ => "unknown SOCKS5 error",
    }
}

pub async fn connect_tcp_async(
    target_host: &str,
    target_port: u16,
    proxy: Option<&DesktopProxyOptions>,
    timeout: Duration,
) -> Result<TcpStream> {
    tokio::time::timeout(timeout, async {
        match proxy {
            Some(proxy) => connect_via_proxy_async(proxy, target_host, target_port).await,
            None => TcpStream::connect((target_host, target_port))
                .await
                .map_err(|error| AppError::Other(format!("Connect failed: {error}"))),
        }
    })
    .await
    .map_err(|_| timeout_error(target_host, target_port, proxy))?
}

pub fn connect_tcp_blocking(
    target_host: &str,
    target_port: u16,
    proxy: Option<&DesktopProxyOptions>,
    timeout: Duration,
) -> Result<StdTcpStream> {
    match proxy {
        Some(proxy) => connect_via_proxy_blocking(proxy, target_host, target_port, timeout),
        None => connect_blocking_socket(target_host, target_port, timeout)
            .map_err(|error| AppError::Other(format!("Connect failed: {error}"))),
    }
}

fn timeout_error(
    target_host: &str,
    target_port: u16,
    proxy: Option<&DesktopProxyOptions>,
) -> AppError {
    if let Some(proxy) = proxy {
        AppError::Other(format!(
            "Connect timed out via {} proxy {}:{} to {}:{}",
            proxy.proxy_type.label(),
            proxy.host,
            proxy.port,
            target_host,
            target_port
        ))
    } else {
        AppError::Other(format!("Connect timed out: {target_host}:{target_port}"))
    }
}

async fn connect_via_proxy_async(
    proxy: &DesktopProxyOptions,
    target_host: &str,
    target_port: u16,
) -> Result<TcpStream> {
    let mut stream = TcpStream::connect((proxy.host.as_str(), proxy.port))
        .await
        .map_err(|error| {
            AppError::Other(format!(
                "Connect to {} proxy {}:{} failed: {error}",
                proxy.proxy_type.label(),
                proxy.host,
                proxy.port
            ))
        })?;

    match proxy.proxy_type {
        DesktopProxyType::Http => {
            negotiate_http_connect_proxy_async(&mut stream, proxy, target_host, target_port).await?
        }
        DesktopProxyType::Socks5 => {
            negotiate_socks5_proxy_async(&mut stream, proxy, target_host, target_port).await?
        }
    }

    Ok(stream)
}

fn connect_via_proxy_blocking(
    proxy: &DesktopProxyOptions,
    target_host: &str,
    target_port: u16,
    timeout: Duration,
) -> Result<StdTcpStream> {
    let mut stream = connect_blocking_socket(&proxy.host, proxy.port, timeout).map_err(|error| {
        AppError::Other(format!(
            "Connect to {} proxy {}:{} failed: {error}",
            proxy.proxy_type.label(),
            proxy.host,
            proxy.port
        ))
    })?;
    stream
        .set_read_timeout(Some(timeout))
        .map_err(|error| AppError::Other(format!("Set proxy read timeout failed: {error}")))?;
    stream
        .set_write_timeout(Some(timeout))
        .map_err(|error| AppError::Other(format!("Set proxy write timeout failed: {error}")))?;

    match proxy.proxy_type {
        DesktopProxyType::Http => {
            negotiate_http_connect_proxy_blocking(&mut stream, proxy, target_host, target_port)?
        }
        DesktopProxyType::Socks5 => {
            negotiate_socks5_proxy_blocking(&mut stream, proxy, target_host, target_port)?
        }
    }

    Ok(stream)
}

fn connect_blocking_socket(host: &str, port: u16, timeout: Duration) -> std::io::Result<StdTcpStream> {
    let addrs = (host, port).to_socket_addrs()?;
    let mut last_error = None;
    for addr in addrs {
        match StdTcpStream::connect_timeout(&addr, timeout) {
            Ok(stream) => return Ok(stream),
            Err(error) => last_error = Some(error),
        }
    }

    Err(last_error.unwrap_or_else(|| {
        std::io::Error::new(
            std::io::ErrorKind::AddrNotAvailable,
            format!("Resolve {host}:{port} returned no addresses"),
        )
    }))
}

async fn negotiate_http_connect_proxy_async(
    stream: &mut TcpStream,
    proxy: &DesktopProxyOptions,
    target_host: &str,
    target_port: u16,
) -> Result<()> {
    let authority = format_proxy_authority(target_host, target_port);
    let mut request = format!(
        "CONNECT {authority} HTTP/1.1\r\nHost: {authority}\r\nProxy-Connection: Keep-Alive\r\n"
    );
    if let Some(username) = proxy.username.as_deref() {
        let password = proxy.password.as_deref().unwrap_or("");
        let encoded =
            base64::engine::general_purpose::STANDARD.encode(format!("{username}:{password}"));
        request.push_str(&format!("Proxy-Authorization: Basic {encoded}\r\n"));
    }
    request.push_str("\r\n");

    stream
        .write_all(request.as_bytes())
        .await
        .map_err(|error| AppError::Other(format!("Write HTTP proxy CONNECT failed: {error}")))?;

    let headers = read_http_headers_async(stream).await?;
    let status_line = headers.lines().next().unwrap_or_default().trim().to_string();
    let mut parts = status_line.split_whitespace();
    let _http_version = parts.next().unwrap_or_default();
    let status_code = parts.next().unwrap_or_default();
    if status_code != "200" {
        return Err(AppError::Other(format!(
            "HTTP proxy CONNECT failed for {target_host}:{target_port}: {status_line}"
        )));
    }
    Ok(())
}

fn negotiate_http_connect_proxy_blocking(
    stream: &mut StdTcpStream,
    proxy: &DesktopProxyOptions,
    target_host: &str,
    target_port: u16,
) -> Result<()> {
    let authority = format_proxy_authority(target_host, target_port);
    let mut request = format!(
        "CONNECT {authority} HTTP/1.1\r\nHost: {authority}\r\nProxy-Connection: Keep-Alive\r\n"
    );
    if let Some(username) = proxy.username.as_deref() {
        let password = proxy.password.as_deref().unwrap_or("");
        let encoded =
            base64::engine::general_purpose::STANDARD.encode(format!("{username}:{password}"));
        request.push_str(&format!("Proxy-Authorization: Basic {encoded}\r\n"));
    }
    request.push_str("\r\n");

    stream
        .write_all(request.as_bytes())
        .map_err(|error| AppError::Other(format!("Write HTTP proxy CONNECT failed: {error}")))?;

    let headers = read_http_headers_blocking(stream)?;
    let status_line = headers.lines().next().unwrap_or_default().trim().to_string();
    let mut parts = status_line.split_whitespace();
    let _http_version = parts.next().unwrap_or_default();
    let status_code = parts.next().unwrap_or_default();
    if status_code != "200" {
        return Err(AppError::Other(format!(
            "HTTP proxy CONNECT failed for {target_host}:{target_port}: {status_line}"
        )));
    }
    Ok(())
}

async fn negotiate_socks5_proxy_async(
    stream: &mut TcpStream,
    proxy: &DesktopProxyOptions,
    target_host: &str,
    target_port: u16,
) -> Result<()> {
    let mut methods = vec![0x00_u8];
    let use_auth = proxy.username.is_some();
    if use_auth {
        methods.push(0x02);
    }
    let mut greeting = vec![0x05, methods.len() as u8];
    greeting.extend_from_slice(&methods);
    stream
        .write_all(&greeting)
        .await
        .map_err(|error| AppError::Other(format!("Write SOCKS5 greeting failed: {error}")))?;

    let mut selection = [0_u8; 2];
    stream.read_exact(&mut selection).await.map_err(|error| {
        AppError::Other(format!("Read SOCKS5 method selection failed: {error}"))
    })?;
    validate_socks5_selection(selection, use_auth, stream, proxy).await?;
    write_socks5_connect_request_async(stream, target_host, target_port).await?;
    read_socks5_connect_response_async(stream).await
}

fn negotiate_socks5_proxy_blocking(
    stream: &mut StdTcpStream,
    proxy: &DesktopProxyOptions,
    target_host: &str,
    target_port: u16,
) -> Result<()> {
    let mut methods = vec![0x00_u8];
    let use_auth = proxy.username.is_some();
    if use_auth {
        methods.push(0x02);
    }
    let mut greeting = vec![0x05, methods.len() as u8];
    greeting.extend_from_slice(&methods);
    stream
        .write_all(&greeting)
        .map_err(|error| AppError::Other(format!("Write SOCKS5 greeting failed: {error}")))?;

    let mut selection = [0_u8; 2];
    stream.read_exact(&mut selection).map_err(|error| {
        AppError::Other(format!("Read SOCKS5 method selection failed: {error}"))
    })?;
    validate_socks5_selection_blocking(selection, use_auth, stream, proxy)?;
    write_socks5_connect_request_blocking(stream, target_host, target_port)?;
    read_socks5_connect_response_blocking(stream)
}

async fn validate_socks5_selection(
    selection: [u8; 2],
    use_auth: bool,
    stream: &mut TcpStream,
    proxy: &DesktopProxyOptions,
) -> Result<()> {
    if selection[0] != 0x05 {
        return Err(AppError::Other(format!(
            "Unsupported SOCKS proxy version: {}",
            selection[0]
        )));
    }
    match selection[1] {
        0x00 => Ok(()),
        0x02 if use_auth => authenticate_socks5_proxy_async(stream, proxy).await,
        0xFF => Err(AppError::Other(
            "SOCKS5 proxy did not accept any supported authentication method".to_string(),
        )),
        method => Err(AppError::Other(format!(
            "Unsupported SOCKS5 authentication method selected: {method}"
        ))),
    }
}

fn validate_socks5_selection_blocking(
    selection: [u8; 2],
    use_auth: bool,
    stream: &mut StdTcpStream,
    proxy: &DesktopProxyOptions,
) -> Result<()> {
    if selection[0] != 0x05 {
        return Err(AppError::Other(format!(
            "Unsupported SOCKS proxy version: {}",
            selection[0]
        )));
    }
    match selection[1] {
        0x00 => Ok(()),
        0x02 if use_auth => authenticate_socks5_proxy_blocking(stream, proxy),
        0xFF => Err(AppError::Other(
            "SOCKS5 proxy did not accept any supported authentication method".to_string(),
        )),
        method => Err(AppError::Other(format!(
            "Unsupported SOCKS5 authentication method selected: {method}"
        ))),
    }
}

async fn write_socks5_connect_request_async(
    stream: &mut TcpStream,
    target_host: &str,
    target_port: u16,
) -> Result<()> {
    let request = build_socks5_connect_request(target_host, target_port)?;
    stream.write_all(&request).await.map_err(|error| {
        AppError::Other(format!("Write SOCKS5 connect request failed: {error}"))
    })
}

fn write_socks5_connect_request_blocking(
    stream: &mut StdTcpStream,
    target_host: &str,
    target_port: u16,
) -> Result<()> {
    let request = build_socks5_connect_request(target_host, target_port)?;
    stream
        .write_all(&request)
        .map_err(|error| AppError::Other(format!("Write SOCKS5 connect request failed: {error}")))
}

fn build_socks5_connect_request(target_host: &str, target_port: u16) -> Result<Vec<u8>> {
    let mut request = vec![0x05, 0x01, 0x00];
    if let Ok(ipv4) = target_host.parse::<std::net::Ipv4Addr>() {
        request.push(0x01);
        request.extend_from_slice(&ipv4.octets());
    } else if let Ok(ipv6) = target_host.parse::<std::net::Ipv6Addr>() {
        request.push(0x04);
        request.extend_from_slice(&ipv6.octets());
    } else {
        let domain = target_host.as_bytes();
        if domain.len() > u8::MAX as usize {
            return Err(AppError::Other(format!(
                "SOCKS5 target hostname is too long: {target_host}"
            )));
        }
        request.push(0x03);
        request.push(domain.len() as u8);
        request.extend_from_slice(domain);
    }
    request.extend_from_slice(&target_port.to_be_bytes());
    Ok(request)
}

async fn read_socks5_connect_response_async(stream: &mut TcpStream) -> Result<()> {
    let mut header = [0_u8; 4];
    stream
        .read_exact(&mut header)
        .await
        .map_err(|error| AppError::Other(format!("Read SOCKS5 response header failed: {error}")))?;
    validate_socks5_response_header(header)?;
    consume_socks5_bound_address_async(stream, header[3]).await
}

fn read_socks5_connect_response_blocking(stream: &mut StdTcpStream) -> Result<()> {
    let mut header = [0_u8; 4];
    stream
        .read_exact(&mut header)
        .map_err(|error| AppError::Other(format!("Read SOCKS5 response header failed: {error}")))?;
    validate_socks5_response_header(header)?;
    consume_socks5_bound_address_blocking(stream, header[3])
}

fn validate_socks5_response_header(header: [u8; 4]) -> Result<()> {
    if header[0] != 0x05 {
        return Err(AppError::Other(format!(
            "Unsupported SOCKS proxy response version: {}",
            header[0]
        )));
    }
    if header[1] != 0x00 {
        return Err(AppError::Other(format!(
            "SOCKS5 proxy CONNECT failed: {}",
            socks5_reply_message(header[1])
        )));
    }
    Ok(())
}

async fn consume_socks5_bound_address_async(stream: &mut TcpStream, atyp: u8) -> Result<()> {
    match atyp {
        0x01 => {
            let mut addr = [0_u8; 4];
            stream.read_exact(&mut addr).await.map_err(|error| {
                AppError::Other(format!("Read SOCKS5 IPv4 bind address failed: {error}"))
            })?;
        }
        0x03 => {
            let len = stream.read_u8().await.map_err(|error| {
                AppError::Other(format!("Read SOCKS5 domain length failed: {error}"))
            })?;
            let mut addr = vec![0_u8; len as usize];
            stream.read_exact(&mut addr).await.map_err(|error| {
                AppError::Other(format!("Read SOCKS5 domain bind address failed: {error}"))
            })?;
        }
        0x04 => {
            let mut addr = [0_u8; 16];
            stream.read_exact(&mut addr).await.map_err(|error| {
                AppError::Other(format!("Read SOCKS5 IPv6 bind address failed: {error}"))
            })?;
        }
        _ => return Err(unsupported_bind_address_type(atyp)),
    }
    let mut bind_port = [0_u8; 2];
    stream
        .read_exact(&mut bind_port)
        .await
        .map_err(|error| AppError::Other(format!("Read SOCKS5 bind port failed: {error}")))?;
    Ok(())
}

fn consume_socks5_bound_address_blocking(stream: &mut StdTcpStream, atyp: u8) -> Result<()> {
    match atyp {
        0x01 => {
            let mut addr = [0_u8; 4];
            stream.read_exact(&mut addr).map_err(|error| {
                AppError::Other(format!("Read SOCKS5 IPv4 bind address failed: {error}"))
            })?;
        }
        0x03 => {
            let mut len = [0_u8; 1];
            stream.read_exact(&mut len).map_err(|error| {
                AppError::Other(format!("Read SOCKS5 domain length failed: {error}"))
            })?;
            let mut addr = vec![0_u8; len[0] as usize];
            stream.read_exact(&mut addr).map_err(|error| {
                AppError::Other(format!("Read SOCKS5 domain bind address failed: {error}"))
            })?;
        }
        0x04 => {
            let mut addr = [0_u8; 16];
            stream.read_exact(&mut addr).map_err(|error| {
                AppError::Other(format!("Read SOCKS5 IPv6 bind address failed: {error}"))
            })?;
        }
        _ => return Err(unsupported_bind_address_type(atyp)),
    }
    let mut bind_port = [0_u8; 2];
    stream
        .read_exact(&mut bind_port)
        .map_err(|error| AppError::Other(format!("Read SOCKS5 bind port failed: {error}")))?;
    Ok(())
}

fn unsupported_bind_address_type(atyp: u8) -> AppError {
    AppError::Other(format!("Unsupported SOCKS5 bind address type: {atyp}"))
}

async fn authenticate_socks5_proxy_async(
    stream: &mut TcpStream,
    proxy: &DesktopProxyOptions,
) -> Result<()> {
    let request = build_socks5_auth_request(proxy)?;
    stream.write_all(&request).await.map_err(|error| {
        AppError::Other(format!(
            "Write SOCKS5 username/password auth failed: {error}"
        ))
    })?;

    let mut response = [0_u8; 2];
    stream.read_exact(&mut response).await.map_err(|error| {
        AppError::Other(format!(
            "Read SOCKS5 username/password auth response failed: {error}"
        ))
    })?;
    validate_socks5_auth_response(response)
}

fn authenticate_socks5_proxy_blocking(
    stream: &mut StdTcpStream,
    proxy: &DesktopProxyOptions,
) -> Result<()> {
    let request = build_socks5_auth_request(proxy)?;
    stream.write_all(&request).map_err(|error| {
        AppError::Other(format!(
            "Write SOCKS5 username/password auth failed: {error}"
        ))
    })?;

    let mut response = [0_u8; 2];
    stream.read_exact(&mut response).map_err(|error| {
        AppError::Other(format!(
            "Read SOCKS5 username/password auth response failed: {error}"
        ))
    })?;
    validate_socks5_auth_response(response)
}

fn build_socks5_auth_request(proxy: &DesktopProxyOptions) -> Result<Vec<u8>> {
    let username = proxy.username.as_deref().unwrap_or("");
    let password = proxy.password.as_deref().unwrap_or("");
    if username.len() > u8::MAX as usize || password.len() > u8::MAX as usize {
        return Err(AppError::Other(
            "SOCKS5 proxy username/password exceeds 255 bytes".to_string(),
        ));
    }

    let mut request = vec![0x01, username.len() as u8];
    request.extend_from_slice(username.as_bytes());
    request.push(password.len() as u8);
    request.extend_from_slice(password.as_bytes());
    Ok(request)
}

fn validate_socks5_auth_response(response: [u8; 2]) -> Result<()> {
    if response[1] != 0x00 {
        return Err(AppError::Other(
            "SOCKS5 proxy authentication rejected the supplied credentials".to_string(),
        ));
    }
    Ok(())
}

async fn read_http_headers_async(stream: &mut TcpStream) -> Result<String> {
    let mut response = Vec::with_capacity(1024);
    loop {
        let mut byte = [0_u8; 1];
        let read = stream.read(&mut byte).await.map_err(|error| {
            AppError::Other(format!("Read HTTP proxy response failed: {error}"))
        })?;
        if read == 0 {
            return Err(AppError::Other(
                "HTTP proxy closed the connection before CONNECT completed".to_string(),
            ));
        }
        response.push(byte[0]);
        if response.windows(4).any(|window| window == b"\r\n\r\n") {
            break;
        }
        if response.len() >= 16 * 1024 {
            return Err(AppError::Other(
                "HTTP proxy response headers exceeded 16 KiB".to_string(),
            ));
        }
    }

    let header_end = response
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .map(|index| index + 4)
        .ok_or_else(|| AppError::Other("HTTP proxy response was truncated".to_string()))?;
    Ok(String::from_utf8_lossy(&response[..header_end]).to_string())
}

fn read_http_headers_blocking(stream: &mut StdTcpStream) -> Result<String> {
    let mut response = Vec::with_capacity(1024);
    loop {
        let mut byte = [0_u8; 1];
        let read = stream.read(&mut byte).map_err(|error| {
            AppError::Other(format!("Read HTTP proxy response failed: {error}"))
        })?;
        if read == 0 {
            return Err(AppError::Other(
                "HTTP proxy closed the connection before CONNECT completed".to_string(),
            ));
        }
        response.push(byte[0]);
        if response.windows(4).any(|window| window == b"\r\n\r\n") {
            break;
        }
        if response.len() >= 16 * 1024 {
            return Err(AppError::Other(
                "HTTP proxy response headers exceeded 16 KiB".to_string(),
            ));
        }
    }

    let header_end = response
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .map(|index| index + 4)
        .ok_or_else(|| AppError::Other("HTTP proxy response was truncated".to_string()))?;
    Ok(String::from_utf8_lossy(&response[..header_end]).to_string())
}

fn non_empty_secret(value: String) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}
