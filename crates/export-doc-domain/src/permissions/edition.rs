//! Product boundaries come from the same generated permission catalog as API policy.
use super::*;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ProductEdition {
    #[default]
    Full,
    Document,
    Sales,
    SingleWindow,
}

impl ProductEdition {
    pub fn parse(value: &str) -> Result<Self, String> {
        match value {
            "Full" => Ok(Self::Full),
            "Document" => Ok(Self::Document),
            "Sales" => Ok(Self::Sales),
            "SingleWindow" => Ok(Self::SingleWindow),
            _ => Err("未知产品版本。".into()),
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Full => "Full",
            Self::Document => "Document",
            Self::Sales => "Sales",
            Self::SingleWindow => "SingleWindow",
        }
    }

    pub fn allows(self, key: &str) -> bool {
        resource(key).is_some()
            && (self == Self::Full
                || catalog()
                    .editions
                    .get(self.name())
                    .is_some_and(|keys| keys.iter().any(|allowed| allowed == key)))
    }
}
