use std::{borrow::Cow, collections::BTreeSet};
/// Query features live only for one search; candidates retain the same scoring rules.
pub struct Matcher<'a> {
    text: &'a str,
    grams: BTreeSet<String>,
    attributes: [Vec<usize>; 4],
}
impl<'a> Matcher<'a> {
    pub fn new(text: &'a str) -> Self {
        Self {
            text,
            grams: grams(text),
            attributes: ATTRIBUTES
                .map(|(_, _, compatible, groups)| matching_groups(text, compatible, groups)),
        }
    }
    pub fn score(&self, candidate: &str) -> i64 {
        let query = self.text;
        if query.is_empty() || candidate.is_empty() {
            return 0;
        }
        if query == candidate {
            return 90;
        }
        let exact = if candidate.contains(query) {
            72
        } else if query.contains(candidate) {
            62
        } else {
            0
        };
        let left = &self.grams;
        let right = grams(candidate);
        let denominator = left.len() + right.len();
        let dice = if denominator == 0 {
            0
        } else {
            ((left.intersection(&right).count() * 120) as f64 / denominator as f64)
                .round_ties_even() as i64
        };
        let related = if (query.contains("针织") && candidate.contains("钩编"))
            || (query.contains("钩编") && candidate.contains("针织"))
        {
            12
        } else {
            0
        };
        (exact.max(dice) + related).min(90)
    }
}
fn grams(text: &str) -> BTreeSet<String> {
    let chars: Vec<_> = text.chars().collect();
    if chars.len() <= 2 {
        return if chars.is_empty() {
            BTreeSet::new()
        } else {
            BTreeSet::from([text.into()])
        };
    }
    [2, 3]
        .into_iter()
        .flat_map(|n| chars.windows(n).map(|s| s.iter().collect::<String>()))
        .collect()
}
pub struct Assessment {
    pub penalty: i64,
    pub reasons: Vec<String>,
    pub warnings: Vec<String>,
}
impl Matcher<'_> {
    pub fn attributes(&self, candidate: &str) -> Assessment {
        let mut result = Assessment {
            penalty: 0,
            reasons: vec![],
            warnings: vec![],
        };
        for (index, &(label, penalty, compatible, groups)) in ATTRIBUTES.iter().enumerate() {
            let left = &self.attributes[index];
            let right = matching_groups(candidate, compatible, groups);
            let Some(&first) = left.first() else {
                continue;
            };
            if right.is_empty() {
                result.reasons.push(format!(
                    "{label}：查询为{}，候选未明确限定",
                    groups[first][0]
                ));
            } else if let Some(&same) = left.iter().find(|i| right.contains(i)) {
                result
                    .reasons
                    .push(format!("{label}：{}一致", groups[same][0]));
            } else {
                result.penalty += penalty;
                result.warnings.push(format!(
                    "{label}冲突：查询为{}，候选为{}",
                    groups[first][0], groups[right[0]][0]
                ));
            }
        }
        result.penalty = result.penalty.min(90);
        if result.reasons.is_empty() && result.warnings.is_empty() {
            result.reasons.push("未检测到明显属性冲突".into());
        }
        result
    }
}

type Attribute = (&'static str, i64, bool, &'static [&'static [&'static str]]);
const ATTRIBUTES: [Attribute; 4] = [
    ("性别", 38, false, &[&["男式", "男童"], &["女式", "女童"]]),
    (
        "织造方式",
        24,
        false,
        &[&["针织", "钩编"], &["梭织", "机织"]],
    ),
    (
        "材质",
        28,
        true,
        &[
            &["涤纶", "聚酯", "化纤", "粘胶", "氨纶", "锦纶"],
            &["棉"],
            &["丝", "真丝"],
            &["毛", "羊毛"],
            &["麻"],
        ],
    ),
    (
        "品类",
        32,
        false,
        &[
            &["T恤衫", "T恤"],
            &["睡衣", "睡裙"],
            &["衬衫"],
            &["连衣裙"],
            &["夹克"],
            &["长裤", "短裤", "西裤", "裤子"],
        ],
    ),
];
fn matching_groups(value: &str, compatible: bool, groups: &[&[&str]]) -> Vec<usize> {
    let value = if compatible && value.contains("人棉") {
        Cow::Owned(value.replace("人棉", "粘胶"))
    } else {
        Cow::Borrowed(value)
    };
    groups
        .iter()
        .enumerate()
        .filter(|(_, group)| group.iter().any(|s| value.contains(s)))
        .map(|(i, _)| i)
        .take(if compatible { usize::MAX } else { 1 })
        .collect()
}
