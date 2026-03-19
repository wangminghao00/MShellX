use encoding_rs::Encoding;

pub(super) fn decode_bytes(bytes: &[u8], encoding: Option<&str>) -> String {
    let label = encoding.unwrap_or("utf-8").trim();
    if label.is_empty() || label.eq_ignore_ascii_case("utf-8") || label.eq_ignore_ascii_case("utf8")
    {
        return String::from_utf8_lossy(bytes).to_string();
    }

    if let Some(codec) = Encoding::for_label(label.as_bytes()) {
        let (decoded, _, _) = codec.decode(bytes);
        return decoded.into_owned();
    }

    String::from_utf8_lossy(bytes).to_string()
}
