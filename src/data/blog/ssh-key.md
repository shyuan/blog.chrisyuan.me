---
title: "SSH key 演算法怎麼選：Ed25519、RSA 與 OpenSSH 10.6 後量子簽章"
pubDatetime: 2020-01-06T08:08:25.000Z
modDatetime: 2026-12-06T08:01:00Z
slug: "ssh-key-algorithm-ed25519-rsa-post-quantum"
tags:
  - ssh
  - cli
description: "比較 SSH key 的五種演算法（DSA、ECDSA、Ed25519、RSA、RSA1），整理 OpenSSH 8.8 棄用 ssh-rsa、10.0 移除 DSA，以及 10.6 的後量子簽章 mldsa44-ed25519。"
---

在 [ssh-keygen](https://www.ssh.com/ssh/keygen/) 的 [man page](https://man.openbsd.org/ssh-keygen.1) 說明中有一個 `-t` 參數，可以設定要產生的 SSH key type。目前一般用途選 **Ed25519**；需要相容舊系統才用 RSA 4,096 bits；DSA 已在 OpenSSH 10.0 移除。但單獨使用 Ed25519 不會是長期答案：它和 RSA、ECDSA 一樣擋不住[量子電腦](https://en.wikipedia.org/wiki/Quantum_computing)，OpenSSH 10.6 已開始提供與它混合使用的[後量子簽章](#mldsa44-ed25519後量子過渡期)。另外，OpenSSH 開發版在 2026 年 12 月把 ssh-keygen 的預設 key type 改成 [ECDSA P-384](#openssh-開發版--ssh-keygen-預設改為-ecdsa-p-384尚未釋出)，但目前沒有正式版帶這個預設，最新的 10.6p2 仍然是 Ed25519。

本文比較各種演算法的安全性與適用情境，整理 [OpenSSH](https://www.openssh.com/) 近年的[重要變化](#近年重要變化)，包括 [8.8 棄用 `ssh-rsa` 簽章](#openssh-88--棄用-ssh-rsa-簽章2021)、[後量子金鑰交換](#openssh-90-至-101--後量子金鑰交換2022-至-2025)，以及 10.6 起可用的[後量子簽章金鑰](#openssh-104--106--後量子簽章金鑰2026)。文末也說明如何[檢查手上現有 key](#檢查現有的-key) 的演算法與長度。

## Table of contents

## 演算法比較

OpenSSH 10.6 的 `ssh-keygen -t` 可用的 key type 如下：

```
ecdsa | ecdsa-sk | ed25519 | ed25519-sk | mldsa44-ed25519 | rsa
```

`dsa` 與 `rsa1` 已不在清單內，指定 `-t dsa` 會得到 `unknown key type dsa`。以下依建議程度排序：先是仍在使用的 [Ed25519](#ed25519目前推薦)、[硬體金鑰版本](#ed25519-skecdsa-sk)、後量子的 [`mldsa44-ed25519`](#mldsa44-ed25519後量子過渡期)、[RSA](#rsa) 與 [ECDSA](#ecdsa)，最後是已停用的 [DSA](#dsa已停用) 與 [RSA1](#rsa1已停用)。

### Ed25519（目前推薦）

使用 [SHA-512](https://en.wikipedia.org/wiki/SHA-2) 的 [EdDSA](https://en.wikipedia.org/wiki/EdDSA) 簽章方案，選用 [Curve25519](https://en.wikipedia.org/wiki/Curve25519) 橢圓曲線。在 [OpenSSH 6.5](https://www.openssh.com/txt/release-6.5)（2014）後支援。

**優勢：**

- 長度固定 256 bits，不需要調整
- 安全性和效能最佳
- 沒有可能造成安全漏洞而寫死在程式碼中的常數
- 能抵抗 [side channel attack](https://en.wikipedia.org/wiki/Side-channel_attack)
- 基於 [bcrypt](https://en.wikipedia.org/wiki/Bcrypt) 的新 key 格式

**唯一限制**是在極舊的 SSH client/server 上可能不支援。但截至目前，主流平台（GitHub、GitLab、各大雲端服務）皆已全面支援。

**注意：「推薦」有時效。** Ed25519 基於橢圓曲線，和 RSA、ECDSA 一樣會被 [Shor 演算法](https://en.wikipedia.org/wiki/Shor%27s_algorithm)破解。在後量子簽章普及之前它仍是最佳的單一選擇，但之後的建議會變成與後量子簽章並存，詳見〈[KEX 與簽章：Ed25519 現在還能用嗎？](#kex-與簽章ed25519-現在還能用嗎)〉。

參考：[Ed25519: high-speed high-security signatures](https://ed25519.cr.yp.to/)

### Ed25519-SK、ECDSA-SK

OpenSSH 8.2（2020）起支援的 [FIDO](https://en.wikipedia.org/wiki/FIDO2)/[U2F](https://en.wikipedia.org/wiki/Universal_2nd_Factor) 硬體安全金鑰版本（`ed25519-sk`、`ecdsa-sk`），私鑰綁定在 [YubiKey](https://www.yubico.com/) 等實體裝置上，使用時必須觸碰確認。優先選 `ed25519-sk`；`ecdsa-sk` 只在裝置不支援 Ed25519 時才考慮。詳見〈近年重要變化〉的 [OpenSSH 8.2](#openssh-82--fidou2f-硬體金鑰支援2020)。

### mldsa44-ed25519（後量子，過渡期）

OpenSSH 10.6（2026 年 10 月）起可用的混合式簽章，結合 [ML-DSA-44](https://csrc.nist.gov/pubs/fips/204/final) 與 Ed25519，用來防禦未來量子電腦對簽章的威脅。需要 client 與 server 兩端都是 10.6 以上，也不支援 FIDO 硬體金鑰。建議與 Ed25519 並存，不要取代。詳見〈近年重要變化〉的 [OpenSSH 10.4 / 10.6](#openssh-104--106--後量子簽章金鑰2026)。

### RSA

SSH 協定 version 2 使用的 RSA 演算法，相容性最佳，曾長期是 ssh-keygen 預設的 key type。[OpenSSH 9.5（2023）](https://www.openssh.com/txt/release-9.5)起，ssh-keygen 預設改為產生 Ed25519。

安全性取決於 key 長度，可用 `-b` 參數指定，範圍 1,024 ~ 16,384 bits：

- **1,024 bits**：已被證明安全性不足
- **2,048 bits**：[OpenSSH 8.0](https://www.openssh.com/txt/release-8.0)（2019）以前的預設值，NIST 認可到 2030 年，目前仍安全但建議升級
- **3,072 bits**：8.0 起的預設值，對應 128 位元安全強度，NIST 要求 2031 年起新的保護至少要有這個強度
- **4,096 bits**：推薦用於高安全需求場景

參考：[RSA cryptosystem](https://en.wikipedia.org/wiki/RSA_%28cryptosystem%29)、[NIST SP 800-57 Part 1 Rev. 5](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-57pt1r5.pdf)（Table 2、Table 4）

### ECDSA

在 OpenSSH 5.7 開始支援，有 256、384、521 bits 三種 key 長度可以選擇，指定其他長度會報錯。

**安全疑慮：**

- ECDSA 使用的橢圓曲線由 [NIST](https://www.nist.gov/) 選定，有被 [NSA](https://www.nsa.gov/) 植入後門的疑慮
- 規格複雜，技術上不容易被正確完整實作
- 上述疑慮在 [libssh curve25519 introduction](https://git.libssh.org/projects/libssh.git/tree/doc/curve25519-sha256@libssh.org.txt#n4) 中有詳細說明

**預設值的變動：** OpenSSH 開發版已把 `ssh-keygen` 的預設 key type 改為 ECDSA P-384，還沒有正式版採用，詳見〈近年重要變化〉的 [OpenSSH 開發版](#openssh-開發版--ssh-keygen-預設改為-ecdsa-p-384尚未釋出)。

參考：[Elliptic Curve Digital Signature Algorithm](https://en.wikipedia.org/wiki/Elliptic_Curve_Digital_Signature_Algorithm)

### DSA（已停用）

已被認為是不安全的演算法，不再建議使用。**[OpenSSH 7.0](https://www.openssh.com/txt/release-7.0)（2015）起預設停用，[10.0](https://www.openssh.com/txt/release-10.0)（2025 年 4 月）則完全移除 DSA 簽章演算法**。

參考：[Digital Signature Algorithm](https://en.wikipedia.org/wiki/Digital_Signature_Algorithm)

### RSA1（已停用）

SSH 協定 version 1 專用，僅在極老舊的系統上才會使用。**[OpenSSH 7.6](https://www.openssh.com/txt/release-7.6)（2017）已完全移除 SSH v1 支援**，現在已無使用場景。

## 分類

以底層數學問題區分：

- **RSA**：基於大整數質因數分解的困難度，詳見 [practical difficulty](https://en.wikipedia.org/wiki/Integer_factorization#Difficulty_and_complexity)
- **DSA**：基於有限域上的離散對數問題
- **ECDSA、Ed25519**：基於橢圓曲線上的離散對數問題
- **ML-DSA**：基於[格](https://en.wikipedia.org/wiki/Lattice-based_cryptography)（lattice）問題，`mldsa44-ed25519` 同時包含 Ed25519，因此兩種數學問題都要被攻破才會失效

量子電腦方面，RSA、ECDSA、Ed25519 都會被 Shor 演算法破解，[後量子（PQC）](https://en.wikipedia.org/wiki/Post-quantum_cryptography)簽章就是為了這個問題而設計。

## 近年重要變化

### OpenSSH 8.2 — FIDO/U2F 硬體金鑰支援（2020）

[OpenSSH 8.2](https://www.openssh.com/txt/release-8.2) 新增兩種 key type，支援 FIDO/U2F 硬體安全金鑰（如 YubiKey）：

- `sk-ecdsa-sha2-nistp256`：ECDSA + 硬體金鑰
- `sk-ssh-ed25519`：Ed25519 + 硬體金鑰

產生方式：

```bash
ssh-keygen -t ed25519-sk
```

使用時必須插入實體金鑰並觸碰確認，即使私鑰被竊取，攻擊者沒有實體金鑰也無法使用。適合高安全需求的伺服器管理場景。

### OpenSSH 8.8 — 棄用 ssh-rsa 簽章（2021）

**這是影響最大的變更。** [OpenSSH 8.8](https://www.openssh.com/txt/release-8.8) 預設停用使用 [SHA-1](https://en.wikipedia.org/wiki/SHA-1) 的 `ssh-rsa` 簽章演算法，因為 SHA-1 已被證實可被碰撞攻擊破解。

**影響範圍：**

- 使用舊版 OpenSSH（< 7.2）的伺服器可能無法連線
- 錯誤訊息通常是 `no matching host key type found`

**解法：**

- 最佳方案：升級伺服器端 OpenSSH 並改用 Ed25519
- 暫時方案：在 [`~/.ssh/config`](https://man.openbsd.org/ssh_config.5) 中允許舊演算法

```ssh-config
Host old-server
    HostKeyAlgorithms +ssh-rsa
    PubkeyAcceptedAlgorithms +ssh-rsa
```

注意：RSA key 本身沒有被棄用，只是簽章從 SHA-1（`ssh-rsa`）改為 SHA-256/512（`rsa-sha2-256`、`rsa-sha2-512`）。如果伺服器端支援 OpenSSH 7.2+，現有的 RSA key 仍可正常使用。

### OpenSSH 9.0 至 10.1 — 後量子金鑰交換（2022 至 2025）

[金鑰交換（KEX）](https://en.wikipedia.org/wiki/Key_exchange)要防的是「先存起來、以後再解密」（[store now, decrypt later](https://en.wikipedia.org/wiki/Harvest_now,_decrypt_later)）：攻擊者現在錄下加密連線，等量子電腦出現再解密。這個威脅現在就在發生，所以 KEX 比簽章先換。依 [OpenSSH 官方說明](https://www.openssh.com/pq.html)，時間線如下：

- **[9.0](https://www.openssh.com/txt/release-9.0)（2022 年 4 月）**：預設使用混合式的 [`sntrup761x25519-sha512`](https://ntruprime.cr.yp.to/)
- **[9.9](https://www.openssh.com/txt/release-9.9)（2024 年 9 月）**：新增 `mlkem768x25519-sha256`，基於 NIST 標準化的 [ML-KEM](https://csrc.nist.gov/pubs/fips/203/final)
- **[10.0](https://www.openssh.com/txt/release-10.0)（2025 年 4 月）**：`mlkem768x25519-sha256` 成為預設
- **[10.1 起](https://www.openssh.com/txt/release-10.1)**：連線若沒有用到後量子 KEX，ssh 會顯示警告

這只影響連線時的金鑰交換，不影響 SSH key 的選擇。若想在碰到舊伺服器時直接失敗、而不是默默降級，可以在 `~/.ssh/config` 指定：

```ssh-config
Host *
    KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512
```

舊設備再個別放寬。確認實際協商到的演算法：

```bash
ssh -v host 2>&1 | grep 'kex: algorithm'
```

如果只是要消除警告，可用 [`WarnWeakCrypto no-pq-kex`](https://man.openbsd.org/ssh_config.5#WarnWeakCrypto) 針對特定主機關閉，不必放寬 [KexAlgorithms](https://man.openbsd.org/ssh_config.5#KexAlgorithms)。

### OpenSSH 10.4 / 10.6 — 後量子簽章金鑰（2026）

- **[10.4](https://www.openssh.com/txt/release-10.4)（2026 年 7 月）**：實驗性加入 `mldsa44-ed25519`，結合 ML-DSA-44 與 Ed25519 的混合式簽章，預設關閉
- **[10.6](https://www.openssh.com/txt/release-10.6)（2026 年 10 月 6 日）**：正式啟用 `ssh-mldsa44-ed25519`。演算法名稱拿掉了 `@openssh.com` 後綴，10.4、10.5 產生的實驗性金鑰必須重新產生

產生金鑰前，先確認本機支援的名稱：

```bash
ssh -Q key | grep -i mldsa
ssh-keygen -t mldsa44-ed25519 -C "your_email@example.com"
```

在 OpenSSH 10.6 上實測，`ssh -Q key` 會列出 `ssh-mldsa44-ed25519` 與 `ssh-mldsa44-ed25519-cert`。產生出來的公鑰檔約 1.9 KB、私鑰約 4 KB，比 Ed25519 大很多，`ssh-keygen -l` 則顯示為：

```
512 SHA256:... (MLDSA44-ED25519)
```

這裡的 `512` 不代表實際強度，不能拿來和 RSA 的位元數比較。

10.4、10.5 的實驗版需要自行把演算法用 `+` 加進 `PubkeyAcceptedAlgorithms` 或 `HostKeyAlgorithms`，且它的名稱仍帶 `@openssh.com` 後綴，和 10.6 的 `ssh-mldsa44-ed25519` 不相容，升級後要重新產生金鑰。10.4 以前完全沒有這個演算法，請先升級。

採用混合式的理由是 ML-DSA 還很新：如果哪天它的安全性出問題，Ed25519 至少還能撐住。

**限制：**

- client 與 server 兩端都要 10.6 以上
- 目前沒有 FIDO（`-sk`）版本，YubiKey 還不能存放後量子簽章金鑰
- 標準仍在 [IETF](https://www.ietf.org/) 草案階段，OpenSSH 實作的是 [draft-miller-sshm-mldsa44-ed25519-composite-sigs](https://datatracker.ietf.org/doc/draft-miller-sshm-mldsa44-ed25519-composite-sigs/)，工作群組草案為 [draft-ietf-sshm-composite-sigs](https://datatracker.ietf.org/doc/draft-ietf-sshm-composite-sigs/)

### OpenSSH 開發版 — ssh-keygen 預設改為 ECDSA P-384（尚未釋出）

2026 年 12 月 3 日，OpenSSH 開發版（[openssh-portable](https://github.com/openssh/openssh-portable) master）的 [commit 5b63da24d3](https://github.com/openssh/openssh-portable/commit/5b63da24d3) 把沒有指定 `-t` 時 `ssh-keygen` 產生的 key type 從 Ed25519 改成 ECDSA NIST P-384（`-b 384`）。這個變更還沒有出現在任何正式版，截至 2026 年 12 月 6 日，最新的 [10.6p2](https://www.openssh.com/txt/release-10.6p2)（2026 年 11 月 5 日）仍然預設 Ed25519。

12 月 3 日到 5 日之間還有幾項相關變更，同樣只在開發版：

- 預設簽章演算法的偏好順序改了：ML-DSA-44 與 Ed25519 的混合式排第一，ECDSA NIST P-384 排第二，單純的 Ed25519 排在這兩者之後（[0b47a8f613](https://github.com/openssh/openssh-portable/commit/0b47a8f613)、[310181f853](https://github.com/openssh/openssh-portable/commit/310181f853)）
- 新增 `mldsa87-p384`：ML-DSA-87 與 ECDSA P-384 的混合式簽章，依 [draft-ietf-sshm-composite-sigs](https://datatracker.ietf.org/doc/draft-ietf-sshm-composite-sigs/) 的 -01 版草案，演算法名稱為 `ssh-mldsa87-p384`。commit 訊息註明尚未預設啟用（[fc6f265302](https://github.com/openssh/openssh-portable/commit/fc6f265302)）
- 新增 `ecdsa384-sk`：支援 ES384 的 FIDO 金鑰，commit 訊息註明已用 YubiKey 與修改過的 OpenSK 測試（[67e5abf85f](https://github.com/openssh/openssh-portable/commit/67e5abf85f)）

12 月 2 日，NSA 發出[新聞稿](https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/)，並公布建議文件〈[Immediate Actions to Push Toward Post-Quantum](https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF)〉，要求盤點時標記「P-384 或 P-521 以外的橢圓曲線（用於 ECDH、ECDSA）與 EdDSA」（據 [CSO 報導](https://www.csoonline.com/article/4256210/nsa-urges-immediate-post-quantum-shift-after-ai-labs-report-cryptography-breakthroughs.html)引述）。[Gizmodo](https://gizmodo.com/nsa-urges-immediate-encryption-upgrades-following-discoveries-by-ai-companies-2000848325) 指出，這些是 CNSA 1.0 與 2.0 都未核准的演算法，文件沒有說它們已被破解。

密碼學家 Filippo Valsorda 的解讀是，這份清單實際上涵蓋 P-256、X25519 與 Ed25519，所以 AI 公司通報的可能是這些曲線在傳統電腦上的攻擊（據 CSO 轉述）。NSA 沒有證實。[CISA、NSA 與 ONCD 的聯合聲明](https://www.cisa.gov/news-events/news/joint-statement-recent-advances-cryptographic-and-cybersecurity-capabilities)只說 AI 公司通報了影響部分現行密碼學的發現，目前評估不構成立即且廣泛的威脅；12 月 5 日 [Anthropic 與 OpenAI 的聯合聲明](https://www.anthropic.com/news/joint-statement-cryptography)同樣沒有指明演算法。OpenSSH 的 commit 沒有說明改預設為 P-384 是否與此有關。

**對選 key 的影響：**

- 已釋出的版本不變：不帶 `-t` 的 `ssh-keygen` 在 9.5 到 10.6p2 仍然產生 Ed25519
- 明確指定 `-t` 的指令不受影響。新版釋出後，不帶 `-t` 的指令會因 OpenSSH 版本不同而產生不同類型的 key，腳本和文件建議一律寫明 `-t`
- commit 訊息沒有說明改預設的理由，正式的 release notes 出來之前不宜推測。ECDSA 的取捨見〈[ECDSA](#ecdsa)〉。目前沒有官方說法指出 Ed25519 已被破解，本文的建議在 release notes 與 NSA 的進一步說明出來之前維持不變

## KEX 與簽章：Ed25519 現在還能用嗎？

**現在繼續用 Ed25519 是合理的。** 簽章只在連線當下證明身分：攻擊者不能拿事後錄下的簽章去登入，也不能拿它回頭解密過去的連線。

但它有期限。能破密的量子電腦（cryptographically relevant quantum computer，簡稱 [CRQC](https://www.ncsc.gov.uk/whitepaper/next-steps-preparing-for-post-quantum-cryptography)）出現後，Shor 演算法可以從公鑰直接算出私鑰，而公鑰本來就是公開的：主機公鑰在握手時以明文傳送，使用者公鑰也常放在 `github.com/<user>.keys`。

另外，後量子 KEX 擋不住主動攻擊。攻擊者偽造主機金鑰簽章做[中間人](https://en.wikipedia.org/wiki/Man-in-the-middle_attack)時，可以分別跟兩端各做一次 ML-KEM，KEX 再強也沒用。所以簽章最後還是要換，只是可以等到 CRQC 實用化之前換完。

如果你用 [SSH 憑證（CA）](https://man.openbsd.org/ssh-keygen.1#CERTIFICATES)，CA 金鑰應該優先換。

### 各平台版本現況（2026 年 12 月）

- **macOS**：內建 `OpenSSH_10.5p1`，最多只有實驗版，現在不建議用它產生後量子金鑰，可改用 [Homebrew](https://brew.sh/) 的 openssh
- **[Debian](https://www.debian.org/) 13（trixie）**：stable 為 10.0p1，不支援；[trixie-backports](https://tracker.debian.org/pkg/openssh) 已有 10.6p2，加入 backports 來源後用 `apt install -t trixie-backports openssh-client` 安裝，伺服器端則把 `openssh-client` 換成 `openssh-server`
- **Debian testing / unstable**：已是 10.6p2

## 如何選擇

### 一般用途（目前推薦）

選用 **Ed25519**，安全、快速、key 短：

```bash
ssh-keygen -t ed25519 -C "your_email@example.com"
```

[GitHub](https://github.com/)、[GitLab](https://gitlab.com/) 及所有主流雲端服務皆已支援。這是目前的建議，等兩端都支援後量子簽章時，請改看[下一節](#前瞻與過渡期)。

指令一律寫明 `-t`：開發版已把預設改成 ECDSA P-384，不帶 `-t` 的 `ssh-keygen` 在不同 OpenSSH 版本會產生不同類型的 key，詳見〈近年重要變化〉的 [OpenSSH 開發版](#openssh-開發版--ssh-keygen-預設改為-ecdsa-p-384尚未釋出)。

### 前瞻與過渡期

兩端都是 OpenSSH 10.6 以上時，可以再加一把 `mldsa44-ed25519`，與 Ed25519 並存，舊伺服器才不會連不上：

```bash
ssh-keygen -t mldsa44-ed25519 -C "your_email@example.com"
```

### 需要相容舊系統

選用 **RSA 4,096 bits**：

```bash
ssh-keygen -t rsa -b 4096 -C "your_email@example.com"
```

### 高安全需求（搭配硬體金鑰）

選用 **Ed25519-SK**，需搭配 FIDO2 硬體金鑰：

```bash
ssh-keygen -t ed25519-sk -C "your_email@example.com"
```

### 速查表

不確定手上的 key 是哪種？見〈[檢查現有的 key](#檢查現有的-key)〉。

| 演算法                                              | 推薦程度             | Key 長度              | 支援版本                     | 備註                                          |
| --------------------------------------------------- | -------------------- | --------------------- | ---------------------------- | --------------------------------------------- |
| [Ed25519](#ed25519目前推薦)                         | 目前最推薦           | 256 bits（固定）      | OpenSSH 6.5+                 | 安全、快速、key 短                            |
| [RSA](#rsa)                                         | 次選                 | 3,072-4,096 bits      | 全版本                       | 相容性最佳                                    |
| [ECDSA](#ecdsa)                                     | 不建議               | 256/384/521 bits      | OpenSSH 5.7+                 | NIST 曲線有疑慮，開發版預設 P-384（尚未釋出） |
| [Ed25519-SK](#ed25519-skecdsa-sk)                   | 高安全               | 256 bits（固定）      | OpenSSH 8.2+                 | 需硬體金鑰                                    |
| [ML-DSA-44 + Ed25519](#mldsa44-ed25519後量子過渡期) | 後量子（過渡期並存） | 公鑰 1,312 + 32 bytes | OpenSSH 10.6+（10.4 起實驗） | 兩端都要新版、不支援 FIDO                     |
| [DSA](#dsa已停用)                                   | 禁用                 | 1,024 bits（固定）    | 已移除                       | 7.0 預設停用、10.0 移除                       |
| [RSA1](#rsa1已停用)                                 | 禁用                 | —                     | 已停止支援                   | SSH v1 已淘汰                                 |

## 檢查現有的 key

產生 key 只是第一步。手上那把用了好幾年的 key 到底是什麼演算法、多長，可以用 `ssh-keygen -l` 查：

```bash
ssh-keygen -l -f ~/.ssh/id_rsa.pub
```

```
3072 SHA256:xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx user@host (RSA)
```

第一欄 `3072` 是 key 長度（bit），最後括號是演算法。Ed25519 固定顯示 `256 ... (ED25519)`，FIDO key 則顯示 `(ED25519-SK)`，後量子的 `mldsa44-ed25519` 顯示 `512 ... (MLDSA44-ED25519)`（這個數字不具比較意義）。

一次檢查整個 `~/.ssh`：

```bash
for f in ~/.ssh/*.pub; do ssh-keygen -l -f "$f"; done
```

公鑰、私鑰都能查，直接查 `.pub` 最省事。查私鑰時 ssh-keygen 會先讀旁邊的 `.pub`；新版 OpenSSH 格式的私鑰裡本來就含公鑰，所以通常不需要 passphrase。只有舊式 [PEM](https://en.wikipedia.org/wiki/Privacy-Enhanced_Mail) 格式、有加密、而且旁邊沒有 `.pub` 的私鑰，才會要求輸入 passphrase。

### 其他情境

| 想查的對象                                                    | 指令                                                                                         |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [ssh-agent](https://man.openbsd.org/ssh-agent.1) 已載入的 key | `ssh-add -l`                                                                                 |
| 遠端主機的 host key                                           | `ssh-keyscan -t rsa example.com 2>/dev/null \| ssh-keygen -l -f -`                           |
| 用 [OpenSSL](https://www.openssl.org/) 交叉確認               | `ssh-keygen -e -m PKCS8 -f ~/.ssh/id_rsa.pub \| openssl pkey -pubin -noout -text \| head -1` |

OpenSSL 那行會輸出 `Public-Key: (3072 bit)`。要先用 `ssh-keygen -e -m PKCS8` 把 OpenSSH 的單行公鑰轉成 OpenSSL 能讀取的格式，再交給 `openssl pkey -pubin`。另外，openssl 也讀不了新版 OpenSSH 的私鑰格式（`-----BEGIN OPENSSH PRIVATE KEY-----`），需要轉換後才能使用。

**如果查出來是 RSA 2048 bits 以下，建議趁這次換掉**：一般用途直接改用 Ed25519；需要相容舊系統再用 `ssh-keygen -t rsa -b 4096`。

## 參考資源

- [Arch Linux Wiki - SSH keys](https://wiki.archlinux.org/title/SSH_keys)：各種 key type 的選擇和比較，介紹非常詳細
- [Ed25519 keys](https://blog.mozilla.org/warner/2011/11/29/ed25519-keys/)：Mozilla 工程師 Brian Warner 介紹 Ed25519 的運作原理
- [Upgrade Your SSH Key to Ed25519](https://medium.com/risan/upgrade-your-ssh-key-to-ed25519-c6e8d60d3c54)
- [OpenSSH 8.2 Release Notes](https://www.openssh.com/txt/release-8.2)：FIDO/U2F 支援
- [OpenSSH 8.8 Release Notes](https://www.openssh.com/txt/release-8.8)：棄用 ssh-rsa 簽章
- [OpenSSH 9.5 Release Notes](https://www.openssh.com/txt/release-9.5)：ssh-keygen 預設改為 Ed25519
- [OpenSSH 10.0 Release Notes](https://www.openssh.com/txt/release-10.0)：預設 mlkem768x25519-sha256、移除 DSA
- [OpenSSH Post-Quantum Cryptography](https://www.openssh.com/pq.html)：後量子金鑰交換官方說明
- NIST 後量子標準：[FIPS 203](https://csrc.nist.gov/pubs/fips/203/final)（ML-KEM）、[FIPS 204](https://csrc.nist.gov/pubs/fips/204/final)（ML-DSA）
- [OpenSSH 10.4 Release Notes](https://www.openssh.com/txt/release-10.4)：首次實驗性加入 mldsa44-ed25519
- [OpenSSH 10.6 Release Notes](https://www.openssh.com/txt/release-10.6)：正式啟用 ssh-mldsa44-ed25519
- 2026 年 12 月 AI 與密碼學公告：[NSA〈Immediate Actions to Push Toward Post-Quantum〉](https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF)、[NSA 新聞稿](https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/)（12 月 2 日）、[CISA、NSA 與 ONCD 聯合聲明](https://www.cisa.gov/news-events/news/joint-statement-recent-advances-cryptographic-and-cybersecurity-capabilities)（2026 年 12 月 2 日）、[Anthropic 與 OpenAI 聯合聲明](https://www.anthropic.com/news/joint-statement-cryptography)（2026 年 12 月 5 日）
- [openssh-portable commit 5b63da24d3](https://github.com/openssh/openssh-portable/commit/5b63da24d3)：開發版將 ssh-keygen 預設改為 ECDSA NISTP384（尚未釋出）
- [Debian Package Tracker - openssh](https://tracker.debian.org/pkg/openssh)
