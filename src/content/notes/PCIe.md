---
title: "PCIe"
uuid: "01a2500c-5d53-7553-9ff7-3aa086ac1bd8"
description: "PCIe 是 PCI 的后继标准，用高速串行的点对点链路取代共享总线。这篇说明它的连接方式，以及为什么仍被称为总线。"
date: 2026-09-20
updated: 2026-12-07
role: topic
tags: ["硬件", "基础设施"]
aliases: ["PCI Express"]
---

<!-- synced:obsidian source="3 永久/PCIe.md" -->

**PCIe**（PCI Express）是 [[PCI]] 的后继标准，现在服务器和个人电脑主要使用它连接 GPU、网卡、存储等设备。

## 点对点通信

PCIe 采用高速串行传输，设备使用独立的点对点链路，不再共享同一条总线，也可以通过交换机扩展。

<img src="/images/obsidian/PCIe/image-20261207182625700-2e4939.png" alt="PCIe 点对点通信：每个设备通过独立链路连接 Root Complex" style="zoom:50%;" />

## 为什么还叫总线

虽然 PCIe 已经不是传统意义上的共享总线，但由于历史原因，工程师仍然习惯称它为 PCIe 总线。

两者的逐项对比见[[总线#PCI 与 PCIe 对比|总线]]。
