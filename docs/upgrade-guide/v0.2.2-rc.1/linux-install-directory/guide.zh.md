---
kind: upgrade-guide
description: Linux Desktop 测试包将安装目录改为英文路径。
---

# Linux Desktop 安装目录

[English](guide.md) | 中文

## 变更

Linux Desktop 测试包的安装目录从 `/opt/智维小 C` 改为 `/opt/zhiwei-xiaoc`，以避开麒麟上的 ASAR 查找失败。Debian 包名仍为 `zhiwei-xiaoc`；桌面菜单名称仍为智维小 C，运行时包标识保持不变。

## 迁移

1. 使用 `sudo apt install ./<installer>.deb` 安装替换版本。
2. 将手动创建的启动器或脚本中的 `/opt/智维小 C/zhiwei-xiaoc` 改为 `/opt/zhiwei-xiaoc/zhiwei-xiaoc`。
3. 从更新后的桌面菜单项启动，确认启动完成。现有用户数据不需要移动。
