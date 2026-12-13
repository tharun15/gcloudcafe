---
title: "TLS for DevOps Engineers (Part 1): Keys, CSRs, CAs, and the Chain of Trust Demystified"
meta_title: "TLS & PKI for DevOps: Keys, CSRs, CAs & Chain of Trust"
description: "An architectural guide to TLS foundations: separating identity, key exchange, and encryption, CSR custody boundaries, PKI trust chains, and Public vs Private CA design."
date: 2026-08-14
image: "/images/tls-part1-foundations.jpg"
categories: ["Security", "DevOps", "Architecture", "TLS"]
tags: ["TLS", "SSL", "Cryptography", "Certificates", "OpenSSL", "DevOps", "Security"]
author: tharun-vempati
series: "TLS & mTLS Architecture for DevOps Engineers"
series_order: 1
series_image: "/images/series-images/tls-mtls-architecture-cover.jpg"
series_description: "Master modern TLS & mTLS architecture for DevOps & Kubernetes: Key generation, CSRs, PKI trust chains, 1-RTT vs 0-RTT handshakes, cipher suites, Java Keystores, and production incident recovery."
featured: false
draft: false
faqs:
  - question: "What is the difference between a private key and a CSR in TLS?"
    answer: "A private key is a secret cryptographic key that never leaves the server and proves identity via digital signatures. A Certificate Signing Request (CSR) contains only the public key and requested hostnames (SANs), signed by the private key to prove ownership to a Certificate Authority."
  - question: "What is a Subject Alternative Name (SAN) in modern TLS certificates?"
    answer: "SAN is an X.509 extension listing all DNS names, wildcards, and IP addresses valid for a certificate. Modern browsers, Go, and OpenSSL stacks ignore the legacy Common Name (CN) field and reject certificates without a matching SAN."
  - question: "How do you verify an X.509 certificate chain with OpenSSL?"
    answer: "Run openssl verify -CAfile ca-chain.crt server.crt. If the server certificate chains cleanly back to a trusted authority in ca-chain.crt, OpenSSL returns server.crt: OK."
---

Most production TLS outages are not cryptography bugs. They are **trust-boundary and lifecycle mistakes**: serving a leaf certificate without its intermediate chain, omitting a Subject Alternative Name (SAN), or relying on a certificate whose private key was rotated without reloading the process.

If you design cloud infrastructure, Kubernetes ingress, or microservice platforms, you do not need to memorize elliptic-curve math. You need an exact mental model of **who trusts whom, what stays secret, and where verification fails**.

This 3-part series approaches TLS and mTLS from a systems-architecture perspective:

- **Part 1 (This Guide):** Cryptographic separation of duties, key/CSR custody boundaries, the Chain of Trust, and Public vs. Private PKI.
- **Part 2:** [TLS 1.2 vs. TLS 1.3 handshakes, latency, SNI/ALPN routing, and wire-level debugging](/blog/tls-demystified-part2-handshake-ciphers-and-troubleshooting/).
- **Part 3:** [Mutual TLS (mTLS), KeyStore vs. TrustStore separation, and automated rotation with cert-manager](/blog/tls-demystified-part3-mtls-keystores-and-cert-manager/).

---

## 1. Three Separate Cryptographic Jobs in Modern TLS

A common architectural mistake is treating "TLS encryption" as a single mechanism powered by the server's certificate. In modern **TLS 1.3 (RFC 8446)**, the protocol cleanly separates three distinct responsibilities so that a failure in one layer does not compromise the others.

```mermaid
flowchart LR
    A["1. Identity Authentication<br/>X.509 Cert + Signature<br/>(ECDSA / RSA-PSS)"] --> B["2. Ephemeral Key Agreement<br/>ECDHE (X25519 / P-256)<br/>Forward Secrecy"]
    B --> C["3. Record Encryption<br/>HKDF → Symmetric AEAD<br/>(AES-GCM / ChaCha20)"]
```

| Responsibility | Mechanism in TLS 1.3 | Architectural Purpose |
| :--- | :--- | :--- |
| **Authentication** | X.509 Certificate + `CertificateVerify` signature (`ECDSA`, `RSA-PSS`, `Ed25519`) | Proves the server legitimately controls the private key bound to the requested domain. |
| **Key Exchange** | Ephemeral Diffie-Hellman (`ECDHE` over `X25519` or `P-256`) | Derives a one-time shared secret per connection without transmitting it across the network. |
| **Bulk Encryption & Integrity** | Symmetric AEAD (`AES-256-GCM`, `AES-128-GCM`, `ChaCha20-Poly1305`) | Encrypts application traffic at gigabit speeds using hardware acceleration (AES-NI / ARM Crypto) and rejects tampered packets. |

**The key architectural takeaway:** Your certificate's asymmetric key pair **authenticates identity**—it does **not** encrypt your HTTP payload. Because session keys are derived from ephemeral Diffie-Hellman shares and discarded after the session ends, TLS 1.3 enforces **Forward Secrecy** by design. Even if an attacker steals your server's private key tomorrow, they cannot decrypt traffic recorded yesterday.

---

## 2. Custody Boundaries: Private Key, CSR, and Certificate

When teams provision TLS certificates manually, confusion usually centers on what can be shared safely and what must never leave the host or secrets manager.

```mermaid
sequenceDiagram
    autonumber
    participant App as Workload / Server
    participant CA as Certificate Authority

    Note over App: Generate Private Key (stays local / HSM)
    Note over App: Build CSR (Public Key + SANs + Signature)
    App->>CA: Submit CSR (safe to transmit)
    Note over CA: Verify domain control (ACME / DNS / IAM)
    CA-->>App: Issue Signed Leaf Cert + Intermediate Chain
    Note over App: Serve Leaf + Intermediate (Key stays secret)
```

Three strict rules define a healthy certificate boundary:

1. **The Private Key never crosses the network.** Whether generated locally, inside a Kubernetes pod by `cert-manager`, or inside a Cloud KMS/HSM, the private key stays inside the workload boundary. A Certificate Authority never generates or receives your private key in standard PKI workflows.
2. **The CSR proves key possession without exposing the key.** A Certificate Signing Request bundles your **public key**, organization metadata, and requested hostnames, then signs that bundle with your private key. The CA verifies the signature to confirm you own the matching private key.
3. **SANs are mandatory; Common Name (CN) is legacy.** Modern browsers, Go's `crypto/tls`, and OpenSSL validate hostnames exclusively against the **Subject Alternative Name (SAN)** extension (`DNS:api.example.com`, `IP:10.0.1.15`). A certificate with a valid `CN` but an empty SAN list will be rejected in production.

{{< arch-code title="Generate ECDSA Private Key & SAN-Compliant CSR" file="generate-san-csr.sh" lang="bash" summary="Generates a P-256 private key and a SAN-enabled CSR without relying on legacy Common Name matching." >}}
#!/usr/bin/env bash
set -euo pipefail

# 1. Generate an ECDSA P-256 private key (faster and smaller than RSA-2048/4096)
openssl ecparam -name prime256v1 -genkey -noout -out api.key
chmod 600 api.key

# 2. Define explicit Subject Alternative Names (SANs)
cat > san.cnf <<'EOF'
[req]
default_bits       = 256
prompt             = no
default_md         = sha256
req_extensions     = req_ext
distinguished_name = dn

[dn]
CN = api.example.com

[req_ext]
subjectAltName = @alt_names

[alt_names]
DNS.1 = api.example.com
DNS.2 = *.api.example.com
EOF

# 3. Generate the CSR using the private key and SAN config
openssl req -new -key api.key -out api.csr -config san.cnf

# 4. Inspect the CSR to verify SANs before sending to a CA
openssl req -in api.csr -noout -text | grep -A2 "Subject Alternative Name"
{{< /arch-code >}}

---

## 3. The Chain of Trust and Blast-Radius Isolation

Clients do not maintain a list of every server certificate on the internet. Instead, operating systems, browsers, and container base images ship with a curated **Trust Store** containing roughly 100–150 **Root CA certificates**.

In production PKI, Root CAs almost never sign server certificates directly. They delegate signing to **Intermediate CAs**:

```mermaid
flowchart TD
    Root["Root CA (Offline / Air-Gapped HSM)<br/>Pre-installed in OS and JVM Trust Stores"]
    Inter["Intermediate CA (Online Issuing Tier)<br/>Signed by Root CA · Scoped Validity"]
    Leaf["Leaf Server Certificate (api.example.com)<br/>Signed by Intermediate CA · 24h–90d TTL"]

    Root -->|"Signs"| Inter
    Inter -->|"Signs"| Leaf
```

### Why the Intermediate Tier Exists

- **Blast-radius containment:** If an online issuing CA is compromised, the Root CA revokes that single Intermediate CA without forcing every operating system and browser on Earth to patch its root trust store.
- **Policy segmentation:** Enterprises run separate intermediates per environment (e.g., `prod-k8s-ca`, `staging-ca`, `partner-api-ca`) so a staging compromise cannot mint production identities.

### The #1 Chain Misconfiguration in Production

When a server presents its certificate during a handshake, it must send the **Leaf Certificate followed by all Intermediate Certificates** (`fullchain.pem`), in leaf-to-root order. You do **not** need to send the Root CA—the client must already hold the root locally to trust it.

> **Why "it works in Chrome" hides broken chains:** Desktop browsers often cache intermediates or fetch missing ones dynamically using the certificate's Authority Information Access (AIA) URL. Backend clients (`curl`, Go, Python `requests`, Java `HttpClient`) do **not** perform AIA chasing and fail immediately with `unable to verify the first certificate`.

{{< arch-code title="Verify Certificate Chain, Expiry, and Key Match" file="verify-cert-chain.sh" lang="bash" summary="Checks chain validity, SAN coverage, expiration window, and confirms the private key matches the leaf certificate." >}}
#!/usr/bin/env bash
set -euo pipefail

CERT="${1:-fullchain.pem}"
KEY="${2:-api.key}"
CA_BUNDLE="${3:-ca-chain.pem}"

# 1. Verify the certificate chains cleanly to the trusted CA bundle
openssl verify -CAfile "$CA_BUNDLE" "$CERT"

# 2. Check validity dates, issuer, and SANs
openssl x509 -in "$CERT" -noout -subject -issuer -dates -ext subjectAltName

# 3. Confirm private key and certificate share the exact same public key hash
CERT_PUB=$(openssl x509 -in "$CERT" -pubkey -noout | openssl sha256)
KEY_PUB=$(openssl pkey -in "$KEY" -pubout | openssl sha256)

echo "Cert pubkey: $CERT_PUB"
echo "Key  pubkey: $KEY_PUB"
test "$CERT_PUB" = "$KEY_PUB" && echo "OK: Private key matches certificate"
{{< /arch-code >}}

---

## 4. Public PKI vs. Private PKI: Architectural Decision Matrix

Choosing the right Certificate Authority model depends on **who the clients are** and **whether the hostname is publicly routable**.

| Design Factor | Public CA (Let's Encrypt, DigiCert, Google Trust Services) | Private CA (Vault PKI, GCP CAS, cert-manager CA) | Self-Signed Certificate |
| :--- | :--- | :--- | :--- |
| **Client Trust Distribution** | Trusted out of the box by browsers, OSes, and public SDKs | Requires distributing your Private Root CA into every client Trust Store | Must be manually pinned per client |
| **Internal Hostnames** (`.svc.cluster.local`, RFC 1918 IPs) | Prohibited by CA/Browser Forum rules | Fully supported (including SPIFFE IDs and pod names) | Supported |
| **Typical Certificate TTL** | 47–90 days (automated via ACME) | 1 hour – 30 days (automated via short-lived issuance) | Arbitrary |
| **Best Architectural Fit** | Public APIs, web apps, external load balancers, ingress | East-west microservices, mTLS, internal databases, CI/CD agents | Local dev sandboxes only |

**Architect's rule of thumb:** Never fight public CA validation rules to certify internal service names, and never ship self-signed certificates to staging or production. Use **ACME-automated Public CAs** at the internet edge, and a **Private PKI** with short-lived automated certificates inside your VPC or Kubernetes cluster.

---

## 5. Four Design Pitfalls to Eliminate Early

1. **Long certificate lifetimes hide broken automation.** A 365-day certificate feels convenient until day 366—when nobody remembers how it was provisioned. Short-lived certificates (30–90 days publicly, 24h–7d internally) force automated renewal pipelines to prove they work continuously.
2. **Algorithm inertia (RSA-2048 everywhere).** Unless a legacy appliance requires RSA, default to **ECDSA P-256** (`prime256v1`). It delivers stronger security per bit, smaller certificates (reducing handshake payload size), and dramatically faster signing throughput on busy ingress proxies.
3. **Confusing self-signed certificates with "weak encryption."** A self-signed certificate uses the exact same AES-256-GCM and ECDHE cryptography as a DigiCert certificate. What it lacks is **independent identity verification**, leaving clients unable to distinguish your server from a Man-in-the-Middle proxy.
4. **Shipping root CA updates only to OS packages.** Updating `/etc/ssl/certs` does not automatically update Java's `cacerts`, Python's `certifi` bundle, or distroless containers. Document every runtime trust store in your platform architecture.

---

## Next in This Series

Now that the trust boundaries and PKI hierarchy are clear, **[Part 2](/blog/tls-demystified-part2-handshake-ciphers-and-troubleshooting/)** moves onto the network wire: how TLS 1.3 eliminates a full round trip, how SNI and ALPN route multi-tenant ingress traffic, and how to diagnose production handshake failures systematically.
