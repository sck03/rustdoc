//! Parse the shared office/personnel/announcement download target once for HTTP
//! tickets and desktop saves. Authorization always uses the source operation.
use super::*;
use crate::generated_api::{DOWNLOAD_ANNOUNCEMENT_ATTACHMENT, DOWNLOAD_PERSONNEL_ATTACHMENT};
use serde_json::Value;

pub(super) type Source = (Operation, Vec<(&'static str, String)>);

pub(super) fn parse(input: &Value) -> Result<Source> {
    let operation = crate::generated_api::ALL_OPERATIONS
        .iter()
        .copied()
        .find(|operation| {
            Some(operation.id) == input["operationId"].as_str()
                && (super::super::oa::is_download(*operation)
                    || [
                        DOWNLOAD_PERSONNEL_ATTACHMENT,
                        DOWNLOAD_ANNOUNCEMENT_ATTACHMENT,
                    ]
                    .contains(operation))
        })
        .ok_or_else(|| super::super::error::invalid("未声明此办公材料下载操作。"))?;
    let mut parameters = Vec::with_capacity(3);
    for key in ["id", "submissionId", "attachmentId"] {
        let Some(value) = input.get(key) else {
            continue;
        };
        let value = if key == "attachmentId" && operation == DOWNLOAD_PERSONNEL_ATTACHMENT {
            value
                .as_str()
                .filter(|id| id.len() == 64 && id.bytes().all(|c| c.is_ascii_hexdigit()))
                .map(str::to_owned)
        } else {
            value.as_i64().filter(|id| *id > 0).map(|id| id.to_string())
        }
        .ok_or_else(|| super::super::error::invalid(&format!("下载参数 {key} 无效。")))?;
        parameters.push((key, value));
    }
    if !parameters.iter().any(|(key, _)| *key == "id") {
        return Err(super::super::error::invalid("缺少下载记录编号 id。"));
    }
    Ok((operation, parameters))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn attachment_identifiers_keep_their_source_type() {
        let digest = "a".repeat(64);
        let source =
            json!({"operationId":DOWNLOAD_PERSONNEL_ATTACHMENT.id,"id":7,"attachmentId":digest});
        assert_eq!(parse(&source).unwrap().1[1].1, digest);
        let mut invalid = source.clone();
        invalid["attachmentId"] = json!(8);
        assert!(parse(&invalid).is_err());
        invalid = source;
        invalid["operationId"] = json!(DOWNLOAD_ANNOUNCEMENT_ATTACHMENT.id);
        assert!(parse(&invalid).is_err());
        invalid["attachmentId"] = json!(8);
        assert_eq!(parse(&invalid).unwrap().1[1].1, "8");
        invalid["id"] = json!(0);
        assert!(parse(&invalid).is_err());
        assert!(parse(&json!({"operationId":"GetCurrentUser","id":7})).is_err());
    }
}
