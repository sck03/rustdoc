mod addresses;
mod storage;
pub use addresses::public_address;
use std::net::IpAddr;
use std::time::Duration;
pub use storage::{storage_agent, storage_pooled_agent};

#[derive(Debug)]
struct AddressRejected;
impl std::fmt::Display for AddressRejected {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("拒绝连接未经允许的网络地址。")
    }
}
impl std::error::Error for AddressRejected {}
pub fn address_rejected(error: &ureq::Error) -> bool {
    matches!(error,ureq::Error::Io(cause) if cause.get_ref().is_some_and(|value|value.is::<AddressRejected>()))
}
use ureq::unversioned::{
    resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver},
    transport::NextTimeout,
};

pub fn loopback_host(host: &str) -> bool {
    host.eq_ignore_ascii_case("localhost")
        || host
            .trim_matches(['[', ']'])
            .parse::<IpAddr>()
            .is_ok_and(loopback)
}
fn loopback(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V6(v6) => v6
            .to_ipv4_mapped()
            .map_or_else(|| v6.is_loopback(), |v4| v4.is_loopback()),
        _ => ip.is_loopback(),
    }
}
#[derive(Debug)]
pub struct AllowedResolver {
    pub allow_explicit_loopback: bool,
}
impl Resolver for AllowedResolver {
    fn resolve(
        &self,
        uri: &ureq::http::Uri,
        config: &ureq::config::Config,
        timeout: NextTimeout,
    ) -> Result<ResolvedSocketAddrs, ureq::Error> {
        let addresses = DefaultResolver::default().resolve(uri, config, timeout)?;
        let local = self.allow_explicit_loopback && uri.host().is_some_and(loopback_host);
        if addresses.is_empty()
            || addresses.iter().any(|address| {
                if local {
                    !loopback(address.ip())
                } else {
                    !public_address(address.ip())
                }
            })
        {
            return Err(
                std::io::Error::new(std::io::ErrorKind::PermissionDenied, AddressRejected).into(),
            );
        }
        Ok(addresses)
    }
}

/// Public feeds and policy listings never need private or loopback access.
pub fn public_agent(timeout: Duration) -> ureq::Agent {
    ureq::Agent::with_parts(
        client_config(timeout, false),
        ureq::unversioned::transport::DefaultConnector::new(),
        AllowedResolver {
            allow_explicit_loopback: false,
        },
    )
}

fn client_config(timeout: Duration, storage_methods: bool) -> ureq::config::Config {
    ureq::Agent::config_builder()
        .proxy(None)
        .max_redirects(0)
        .http_status_as_error(false)
        .allow_non_standard_methods(storage_methods)
        .timeout_global(Some(timeout))
        .timeout_resolve(Some(Duration::from_secs(5)))
        .timeout_connect(Some(Duration::from_secs(10)))
        .timeout_recv_response(Some(timeout.min(Duration::from_secs(30))))
        .timeout_recv_body(Some(timeout))
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .provider(ureq::tls::TlsProvider::NativeTls)
                .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
}
