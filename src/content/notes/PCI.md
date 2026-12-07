---
title: "PCI"
uuid: "01a2500c-5cdc-74d6-a2a5-e60a2a8eb9a2"
description: "PCI 是连接主机与外围设备的计算机总线标准。这篇说明它连接什么，以及多个设备共享通道和带宽的通信方式。"
date: 2026-09-20
updated: 2026-12-07
role: topic
tags: ["硬件", "基础设施"]
aliases: ["Peripheral Component Interconnect"]
---

<!-- synced:obsidian source="3 永久/PCI.md" -->

**PCI**（Peripheral Component Interconnect，外围组件互连）是一种计算机[[总线]]标准，用于连接 CPU 所在的主机系统与各种外围硬件设备，使它们能够交换数据。

GPU、网卡、声卡、存储控制器等设备都可以通过 PCI 或其后继标准 [[PCIe]] 与主机进行通信。

## 共享式通信

传统 PCI 是并行、共享式总线：多个设备挂在同一条总线上，共享通信通道和带宽。

<img src="/images/obsidian/PCI/image-20261207180846117-448357.png" alt="PCI 共享式通信：多个设备通过同一条总线连接主桥" style="zoom:50%;" />
