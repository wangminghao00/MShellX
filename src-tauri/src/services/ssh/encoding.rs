pub(super) fn decode_bytes(bytes: &[u8], encoding: Option<&str>) -> String {
    crate::services::terminal_encoding::decode_terminal_bytes(bytes, encoding)
}

pub(super) fn encode_text(text: &str, encoding: Option<&str>) -> Vec<u8> {
    crate::services::terminal_encoding::encode_terminal_text(text, encoding)
}

#[cfg(test)]
mod tests {
    use super::{decode_bytes, encode_text};

    #[test]
    fn gbk_round_trip_works_for_common_chinese_text() {
        let encoded = encode_text("你好，世界", Some("gbk"));
        let decoded = decode_bytes(&encoded, Some("gbk"));
        assert_eq!(decoded, "你好，世界");
    }

    #[test]
    fn utf8_path_keeps_default_behavior() {
        let encoded = encode_text("hello", Some("utf-8"));
        let decoded = decode_bytes(&encoded, Some("utf-8"));
        assert_eq!(decoded, "hello");
    }
}
