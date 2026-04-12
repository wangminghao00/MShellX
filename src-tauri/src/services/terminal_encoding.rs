use encoding_rs::Encoding;

#[must_use]
pub fn decode_terminal_bytes(bytes: &[u8], encoding: Option<&str>) -> String {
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

#[must_use]
pub fn encode_terminal_text(text: &str, encoding: Option<&str>) -> Vec<u8> {
    let label = encoding.unwrap_or("utf-8").trim();
    if label.is_empty() || label.eq_ignore_ascii_case("utf-8") || label.eq_ignore_ascii_case("utf8")
    {
        return text.as_bytes().to_vec();
    }

    if let Some(codec) = Encoding::for_label(label.as_bytes()) {
        let (encoded, _, _) = codec.encode(text);
        return encoded.into_owned();
    }

    text.as_bytes().to_vec()
}

#[cfg(test)]
mod tests {
    use super::{decode_terminal_bytes, encode_terminal_text};

    #[test]
    fn terminal_encoding_gbk_round_trip_works() {
        let encoded = encode_terminal_text("你好，世界", Some("gbk"));
        let decoded = decode_terminal_bytes(&encoded, Some("gbk"));
        assert_eq!(decoded, "你好，世界");
    }
}
