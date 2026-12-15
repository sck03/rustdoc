use crate::{
    QuerySql, Result,
    sql::{self, bind, field},
};

/// Permission alternatives are a union: own records can be outside the actor's
/// current department, so reducing grants to only the largest rank is incorrect.
#[derive(Default, Clone)]
pub struct DataScope<'a> {
    pub restrictions: Vec<ScopeFilter>,
    pub all: bool,
    pub company_wide: bool,
    pub department_wide: bool,
    pub own: bool,
    pub company: &'a str,
    pub department: &'a str,
    pub departments: &'a [String],
    pub personnel_memberships: bool,
    pub personnel_date: Option<&'a str>,
    pub user_id: i64,
}
#[derive(Clone)]
pub enum ScopeFilter {
    Deny,
    Units(Vec<String>),
    Departments(Vec<(String, String)>),
    Projects(Vec<String>),
}
pub(crate) fn restriction_condition(
    rules: &[ScopeFilter],
    record: &str,
    pg: bool,
    bind: &mut impl FnMut(String) -> String,
) -> String {
    let mut clauses = vec![];
    for rule in rules {
        clauses.push(match rule {
            ScopeFilter::Deny => "FALSE".into(),
            ScopeFilter::Units(units) => {
                if units.is_empty() {
                    "FALSE".into()
                } else {
                    format!(
                        "{record}.company IN ({})",
                        units
                            .iter()
                            .map(|v| bind(v.clone()))
                            .collect::<Vec<_>>()
                            .join(",")
                    )
                }
            }
            ScopeFilter::Departments(departments) => {
                if departments.is_empty() {
                    "FALSE".into()
                } else {
                    format!(
                        "({})",
                        departments
                            .iter()
                            .map(|(unit, department)| {
                                let u = bind(unit.clone());
                                let d = bind(department.clone());
                                format!("({record}.company={u} AND {record}.department={d})")
                            })
                            .collect::<Vec<_>>()
                            .join(" OR ")
                    )
                }
            }
            ScopeFilter::Projects(projects) => {
                if projects.is_empty() {
                    "FALSE".into()
                } else {
                    let project = if pg {
                        format!("{record}.body->>'projectId'")
                    } else {
                        format!("json_extract({record}.body,'$.projectId')")
                    };
                    format!(
                        "{project} IN ({})",
                        projects
                            .iter()
                            .map(|v| bind(v.clone()))
                            .collect::<Vec<_>>()
                            .join(",")
                    )
                }
            }
        });
    }
    if clauses.is_empty() {
        "TRUE".into()
    } else {
        clauses.join(" AND ")
    }
}
impl DataScope<'_> {
    pub(crate) fn filter(&self, values: &mut Vec<String>, pg: bool) -> String {
        self.filter_for(values, pg, "r")
    }
    pub(crate) fn filter_for(
        &self,
        values: &mut Vec<String>,
        pg: bool,
        record: &'static str,
    ) -> String {
        let base = self.base_filter(values, pg, record);
        let mut clauses = vec![format!("({base})")];
        if !self.restrictions.is_empty() {
            clauses.push(restriction_condition(
                &self.restrictions,
                record,
                pg,
                &mut |v| bind(values, v, pg),
            ));
        }
        clauses.join(" AND ")
    }
    fn base_filter(&self, values: &mut Vec<String>, pg: bool, record: &'static str) -> String {
        if self.all {
            return "1=1".into();
        }
        if !self.company_wide && !self.department_wide && !self.own {
            return "1=0".into();
        }
        let company = bind(values, self.company, pg);
        let mut alternatives = Vec::new();
        if self.company_wide {
            alternatives.push(if self.personnel_memberships {
                crate::personnel_memberships::filter(
                    values,
                    pg,
                    &company,
                    None,
                    self.personnel_date,
                    record,
                )
            } else {
                format!("{record}.company={company}")
            });
        }
        if self.department_wide {
            let departments = std::iter::once(self.department)
                .chain(self.departments.iter().map(String::as_str))
                .map(|department| bind(values, department, pg))
                .collect::<Vec<_>>()
                .join(",");
            let membership = if self.personnel_memberships {
                crate::personnel_memberships::filter(
                    values,
                    pg,
                    &company,
                    Some(&departments),
                    self.personnel_date,
                    record,
                )
            } else {
                format!("{record}.company={company} AND {record}.department IN ({departments})")
            };
            alternatives.push(format!("({membership})"));
        }
        if self.own {
            let owner = bind(values, self.user_id, pg);
            alternatives.push(format!(
                "({record}.company={company} AND {record}.owner_id=CAST({owner} AS BIGINT))"
            ));
        }
        if alternatives.is_empty() {
            format!("({company} IS NOT NULL AND 1=0)")
        } else {
            format!("({})", alternatives.join(" OR "))
        }
    }
}
#[derive(Default)]
pub struct GenericQuery<'a> {
    pub kind: &'a str,
    pub scope: DataScope<'a>,
    pub filters: &'a [(&'a str, String)],
    pub keyword: &'a str,
    pub search_root: Option<&'a str>,
    pub fields: &'a [(&'a str, &'a str)],
    pub offset: i64,
    pub limit: i64,
}
/// An aggregate may require multiple actions; all scopes must allow each row.
pub struct ScopedQuery<'a> {
    pub kind: &'a str,
    pub scopes: &'a [DataScope<'a>],
    pub company: Option<&'a str>,
    pub fields: &'a [(&'a str, &'a str)],
    pub limit: i64,
}
pub(crate) fn scoped(q: &ScopedQuery<'_>, pg: bool) -> Result<(QuerySql, String)> {
    let mut values = vec![];
    let mut clauses = vec![format!("r.kind={}", sql::bind(&mut values, q.kind, pg))];
    for scope in q.scopes {
        clauses.push(scope.filter(&mut values, pg));
    }
    if let Some(company) = q.company {
        clauses.push(format!("r.company={}", sql::bind(&mut values, company, pg)));
    }
    Ok((
        QuerySql {
            source: crate::query_source::Source::for_kind(q.kind),
            filter: clauses.join(" AND "),
            order: "r.id DESC".into(),
            values,
        },
        sql::projection(q.fields, pg)?,
    ))
}
pub(crate) fn filter_field(name: &str, keys: &[String], pg: bool) -> Result<String> {
    sql::valid_path(name)?;
    let expression = field(name, pg);
    if pg {
        return Ok(expression);
    }
    // SQLite json_extract preserves scalar types; our filter parameters are text.
    if keys
        .iter()
        .any(|key| matches!(key.as_str(), "true" | "false"))
    {
        return Ok(format!(
            "CASE json_type(r.body,'$.{name}') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' ELSE CAST({expression} AS TEXT) END"
        ));
    }
    if keys
        .iter()
        .any(|key| serde_json::from_str::<serde_json::Value>(key).is_ok_and(|v| v.is_number()))
    {
        return Ok(format!("CAST({expression} AS TEXT)"));
    }
    Ok(expression)
}
pub(crate) fn build(q: &GenericQuery<'_>, pg: bool) -> Result<(QuerySql, String)> {
    let mut values = Vec::new();
    let mut clauses = vec![format!("r.kind={}", bind(&mut values, q.kind, pg))];
    clauses.push(q.scope.filter(&mut values, pg));
    for (name, value) in q.filters {
        let expression = if q.kind == "products" && *name == "productCode" {
            sql::normalized(&field(name, pg), pg)
        } else {
            filter_field(name, std::slice::from_ref(value), pg)?
        };
        clauses.push(format!("{expression}={}", bind(&mut values, value, pg)));
    }
    if !q.keyword.is_empty() {
        let root = if let Some(root) = q.search_root {
            sql::valid_path(root)?;
            sql::json_field(root, pg)
        } else {
            "r.body".into()
        };
        // Ordinary words cannot span JSON delimiters. Only structured/escaped
        // searches need the compact canonical serializer on PostgreSQL.
        let text = if pg
            && !q
                .keyword
                .contains(['{', '}', '[', ']', ':', ',', '"', '\\'])
        {
            format!("({root})::text")
        } else if pg {
            format!("exportdoc_record_text({root})")
        } else {
            format!("record_json({root})")
        };
        let keyword = bind(&mut values, q.keyword, pg);
        let cached = q.search_root.is_none()
            && !crate::identity_runtime::supports(q.kind)
            && !crate::workflow_runtime::projects_body(q.kind);
        if cached {
            // Generated metadata is bounded and transactionally follows body.
            // Large documents retain the same full search through the fallback.
            let text = format!("COALESCE(r.search_document,{})", sql::normalized(&text, pg));
            clauses.push(sql::substring(&text, &sql::normalized(&keyword, pg), pg));
        } else {
            clauses.push(sql::contains(&text, &keyword, pg));
        }
    }
    Ok((
        QuerySql {
            source: crate::query_source::Source::for_kind(q.kind),
            filter: clauses.join(" AND "),
            order: "r.id DESC".into(),
            values,
        },
        sql::projection(q.fields, pg)?,
    ))
}
