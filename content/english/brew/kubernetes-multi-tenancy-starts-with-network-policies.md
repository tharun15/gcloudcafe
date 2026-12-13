---
title: "Namespaces Are Not Security Boundaries in Kubernetes"
meta_title: "Why Kubernetes Namespaces Are Not Security Boundaries | Cloud Brew"
description: "Creating separate Kubernetes namespaces for dev, staging, and tenant workloads gives teams a false sense of isolation unless paired with NetworkPolicies and RBAC."
date: 2026-11-05T14:00:00-05:00
author: "Tharun Vempati"
topic: "Kubernetes & OpenShift"
topic_slug: "kubernetes"
shot_time: "60 sec"
myth: "Running dev and prod workloads in separate Kubernetes namespaces isolates network traffic."
reality: "Vanilla Kubernetes uses a flat pod network—any pod can open a TCP socket to another namespace unless blocked."
flow:
  - "Namespace (Naming Scope)"
  - "Default-Deny NetworkPolicy"
  - "ResourceQuota + Least-Privilege SA"
  - "True Tenant Isolation"
points:
  - "Apply default-deny ingress & egress NetworkPolicies on Day 1 for every namespace."
  - "Enforce ResourceQuota and LimitRange so noisy neighbors cannot starve shared nodes."
  - "Set automountServiceAccountToken: false for pods that never call the Kubernetes API."
takeaway: "A vanilla Kubernetes Namespace is just an organizational folder until you lock it down with default-deny NetworkPolicies, ResourceQuotas, and least-privilege ServiceAccounts."
hashtags:
  - "#Kubernetes"
  - "#OpenShift"
  - "#CloudNative"
  - "#DevSecOps"
  - "#PlatformEngineering"
related_url: "/blog/ex280-tips-part3/"
related_title: "EX280 OpenShift Networking, Routes & Security Deep Dive"
related_series: "EX280 – OpenShift Administrator Tips & Tricks"
draft: false
---

*"Don't worry, it runs in its own namespace."* In vanilla Kubernetes, that's one of the riskiest misconceptions in platform security.

By default, **Kubernetes runs a flat pod network**: a compromised dev pod can talk straight to a prod database via DNS unless your CNI enforces NetworkPolicies. Provision every namespace with default-deny policies, quotas, and dedicated ServiceAccounts from Day 1.
