//! Response shapes share one status and error definition.
use super::model::*;

/// HTTP adapters share these failures regardless of the endpoint's success media.
pub(super) fn apply_http_errors(endpoint: &mut Endpoint) {
    if !endpoint.path.starts_with("/api/") {
        return;
    }
    let mut codes = vec!["400", "429", "500", "503", "504"];
    if endpoint.operation.policy.requires_authentication
        || endpoint.operation.policy.requires_desktop_access
    {
        codes.push("401");
    }
    if endpoint.operation.policy.requires_license
        || matches!(&endpoint.operation.policy.access, Access::Rule { .. })
    {
        codes.push("403");
    }
    if endpoint.operation.body.is_some() {
        codes.push("413");
    }
    if matches!(
        endpoint.operation.id,
        "ImportInvoiceTransferPackage" | "ImportUploadedInvoiceTransferPackage"
    ) {
        codes.extend(["404", "409"]);
    }
    codes.extend(
        endpoint
            .operation
            .responses
            .keys()
            .copied()
            .filter(|code| code.parse::<u16>().is_ok_and(|code| code >= 400)),
    );
    for code in codes {
        let (_, response) = if endpoint.method == "head" {
            bare(code)
        } else {
            error(code)
        };
        endpoint.operation.responses.insert(code, response);
    }
}

const BUSINESS_ERRORS: &[&str] = &["400", "403", "404", "409", "503", "504"];
const SESSION_ERRORS: &[&str] = &["400", "401", "403", "404", "409", "429", "503", "504"];

pub(super) fn secured_json(schema: Schema) -> Responses {
    json(schema, SESSION_ERRORS, &[])
}
pub(super) fn business_json(schema: Schema) -> Responses {
    json(schema, BUSINESS_ERRORS, &[])
}
pub(super) fn json(schema: Schema, errors: &[&'static str], empty: &[&'static str]) -> Responses {
    reply("200", "application/json", Some(schema), errors, empty)
}
pub(super) fn reply(
    code: &'static str,
    mime: &'static str,
    schema: Option<Schema>,
    errors: &[&'static str],
    empty: &[&'static str],
) -> Responses {
    let first = schema.map_or_else(|| bare(code), |schema| typed(code, mime, schema));
    std::iter::once(first)
        .chain(errors.iter().map(|code| error(code)))
        .chain(empty.iter().map(|code| bare(code)))
        .collect()
}
pub(super) fn empty(codes: &[&'static str]) -> Responses {
    codes.iter().map(|code| bare(code)).collect()
}
pub(super) fn error(code: &'static str) -> (&'static str, Response) {
    typed(code, "application/json", r("ApiErrorResponse"))
}
pub(super) fn typed(
    code: &'static str,
    mime: &'static str,
    schema: Schema,
) -> (&'static str, Response) {
    (
        code,
        Response {
            description: description(code),
            content: Some(Content::from([(mime, Media { schema })])),
        },
    )
}
pub(super) fn bare(code: &'static str) -> (&'static str, Response) {
    (
        code,
        Response {
            description: description(code),
            content: None,
        },
    )
}
fn description(code: &str) -> &'static str {
    match code {
        "200" => "OK",
        "201" => "Created",
        "202" => "Accepted",
        "204" => "No Content",
        "400" => "Bad Request",
        "401" => "Unauthorized",
        "403" => "Forbidden",
        "404" => "Not Found",
        "409" => "Conflict",
        "413" => "Payload Too Large",
        "416" => "Range Not Satisfiable",
        "426" => "Upgrade Required",
        "429" => "Too Many Requests",
        "500" => "Internal Server Error",
        "503" => "Service Unavailable",
        "504" => "Gateway Timeout",
        _ => panic!("undeclared native response status"),
    }
}
