---
title: "Why Engineers Fail EX280: Clicking the Web Console Instead of Mastering oc CLI"
meta_title: "Passing Red Hat OpenShift EX280: Speed With oc CLI | Cloud Brew"
description: "EX280 gives you 3 hours for 21–23 live OpenShift cluster tasks. Relying on Web Console forms burns minutes you need for troubleshooting and verification."
date: 2026-11-02T09:00:00-05:00
author: "Tharun Vempati"
topic: "Kubernetes & OpenShift"
topic_slug: "kubernetes"
shot_time: "60 sec"
myth: "You have the OpenShift Web Console and official docs in EX280, so CLI fluency is optional."
reality: "21–23 graded tasks in 3 hours leaves ~8 minutes per task—clicking through UI wizards burns your verification buffer."
flow:
  - "Imperative oc Command"
  - "--dry-run=client -o yaml"
  - "oc apply & Live Verify"
points:
  - "Scaffold YAML instantly with oc create ... --dry-run=client -o yaml instead of writing from scratch."
  - "Master HTPasswd secrets, RBAC bindings, quotas, routes, and probes directly in the terminal."
  - "Reserve the final 25 minutes to verify persistence across pod restarts and route endpoints."
takeaway: "In EX280, knowing the right architecture isn't enough—imperative oc CLI speed buys you the verification margin that turns a borderline score into a confident pass."
hashtags:
  - "#RedHat"
  - "#OpenShift"
  - "#EX280"
  - "#Kubernetes"
  - "#Certification"
related_url: "/blog/passing-ex280-exam-part-2-technical-side/"
related_title: "Passing the Red Hat OpenShift Administrator (EX280) Exam – Part 2"
related_series: "Passing the OpenShift Administrator Exam"
draft: false
---

Three hours sounds generous until you face 21–23 live cluster tasks spanning HTPasswd auth, RBAC, storage classes, NetworkPolicies, encrypted routes, and Operators.

Use the Web Console only when inspecting complex Operator forms—do 90% of creation and troubleshooting with imperative `oc` commands and `--dry-run=client -o yaml` so you finish with time to verify every graded objective.
