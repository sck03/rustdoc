# SeaweedFS 局域网存储安装与连接手册

适用项目：ExportDocManager；文档核对日期：2026-11-29。本文固定使用已验收的 SeaweedFS 4.55 社区版，不使用会自动变化的 latest。

这份手册面向第一次搭建文件服务器的用户。正式备份方案为：**A 运行应用，B 保存在线附件，独立设备 C 保存应用恢复点，另留离线副本。** B、C 都可以使用 64 位 Debian 13＋SeaweedFS 官方 Linux 二进制＋系统服务，无须安装 Docker、Rust 编译器或 PostgreSQL。

第 3～8 节分别在 B、C 各操作一次，按提示选择各自角色；第 9 节连接 B，第 10 节连接 C，第 11～12 节处理恢复。**多块硬盘共用一个桶和以后加盘，见第 14 节。** 新装设备如果使用专用数据盘，先完成第 3～4 节，再按第 14.2 节挂载，之后继续第 5～8 节。

目前推荐 SeaweedFS。RustFS 也通过了本项目的兼容与恢复测试，选型依据和测试边界见[局域网附件存储选型与接入](./局域网附件存储选型与接入.md)。本文只提供 SeaweedFS 的操作步骤，避免混用两个产品的参数。

项目程序／Docker 镜像须包含本轮实现。GitHub main 的源码提交不等于 GHCR 或已经安装的程序自动更新；首次部署和换机前，请保留并使用实际验收过的安装包或镜像版本。

## 1. 先分清应用、附件、备份和密码

| 名称 | 用途 | 本文示例 |
| --- | --- | --- |
| A：主设备 | 运行本项目和 PostgreSQL，保存单据、人员、权限等业务记录 | 192.168.1.10 |
| B：附件设备 | 运行 SeaweedFS；edm-files 桶保存在线图片、附件 | 192.168.1.20 |
| C：独立备份设备 | 另一台设备上的 SeaweedFS；edm-backups 桶保存应用恢复点 | 192.168.1.30 |
| D：离线／异地副本 | 移动硬盘等，保存导出的 .edmpoint；复制并核验后可断开保管 | 根据实际情况选择 |

A 可以单独安装和使用；B、C、D 不构成软件首次运行的前置条件。这里给出的是准备正式保存资料时的备份布置。暂时没有 C，可先将完整 .edmpoint 导出到独立移动硬盘并离线保管，接受只能恢复到上次导出时刻的限制。

本文中的 192.168.1.10、192.168.1.20、192.168.1.30、192.168.1.0/24 都是示例。先记下自己的实际地址，再替换命令和表格。C 必须有独立于 B 的机器和数据盘；B 上的另一个桶、目录、分区、容器、虚拟机或插在 B 上的另一块硬盘，都不能当成独立设备 C。

| 凭据 | 用在哪里 | 如何取得 |
| --- | --- | --- |
| Linux 管理员密码 | 安装和维护 B、C | 分别安装 Debian 时设置 |
| S3 Access Key ID／Secret Access Key | 让 A 访问对应设备的桶 | 第 6 节在 B 生成附件凭据，在 C 生成备份凭据 |
| 应用恢复凭证 | 解密应用恢复点 | 在本项目“备份计划”中设置；与上面两个密码无关 |

“存储桶”是对象的逻辑分组，不是一块物理硬盘。一个桶可以使用多盘容量；两个桶也可能都位于同一块盘。技术上可以在 B 同时建附件桶和备份桶，但那只能作为临时／附加副本：B 的整机损坏、误操作或入侵仍可能同时破坏两者。**本手册不再把同机双桶作为正式备份方案。** 独立 C 也不能防止整个场所的火灾、失窃或所有在线设备同时受影响，因此还应保留 D。

## 2. 安装之前准备什么

- 准备附件设备 B 和独立备份设备 C，各自的数据盘、网线，以及安装用 U 盘。已有独立 S3／NAS 备份设备可作为 C，但须核对本项目所需接口及恢复能力。
- A、B、C 接入同一个可信局域网。优先使用网线，并在路由器中为它们设置“地址保留／静态 DHCP”，避免重启后 IP 改变。
- 安装系统会涉及磁盘分区。先转移 B 硬盘上需要保留的资料；有多块盘时，安装阶段只连接准备安装系统的那块空盘，降低选错风险。
- E5200 的指令集模拟已经通过，但本项目没有验收你的实际内存、硬盘和网卡。先完成本文的试用和换机演练，再放入正式资料。不要把模拟结果理解为老硬盘可靠性保证。

每台存储设备使用各自的 /srv/seaweedfs；推荐将第一块数据盘固定挂载在这里。未单独挂载时，它就是系统盘上的目录。先按第 14.2 节确认实际设备和容量，再执行服务安装；已有数据时不能直接挂载空盘遮住原目录。以后第二、第三块盘分别使用 /srv/seaweedfs-disk2、/srv/seaweedfs-disk3。

## 3. 分别在 B、C 上安装 Debian 13

下面以 B 为例；在 C 重复时，主机名改为 edm-backup，地址使用 C 的实际 IP。已经装好 Debian 13 amd64 的设备可直接进入第 4 节。

1. 从 Debian 官方下载页取得 Debian 13 的 amd64 安装镜像。amd64 同时适用于支持 Intel 64 的 Intel 处理器，不是只给 AMD 使用。
2. 用能够写入系统安装镜像的 U 盘工具制作启动盘，按工具提示选中正确的 U 盘。这个操作会覆盖 U 盘原内容。
3. 把 U 盘插到 B，通过开机启动菜单选择 U 盘。老主板通常使用 BIOS 启动；具体按键看主板开机提示。
4. 进入 Install 或 Graphical install，选择语言、键盘和网络。主机名可以填写 edm-s3。
5. 创建普通管理用户，例如 storageadmin。为简化后面的 sudo 操作，在安装器的 root 密码步骤留空，让第一个普通用户取得 sudo 管理能力；该用户自己的密码必须设置。
6. 分区只选择已经确认可以清空的目标磁盘。初次使用可选择“向导：使用整个磁盘”和“所有文件放在同一分区”。已有资料的磁盘不要使用这个选项。
7. 软件选择时保留 SSH server、standard system utilities；作为专用存储机可以取消 Debian desktop environment，减少不需要的桌面程序。
8. 安装完成后拔掉安装 U 盘并重启，使用刚创建的普通用户登录。

查看 B 的地址：

~~~sh
hostname -I
~~~

记下有线局域网地址。到路由器中为它保留固定地址；本文后续用 192.168.1.20 代表它。

可以在 B 的键盘上继续操作，也可以在另一台电脑的终端／PowerShell 中连接：

~~~text
ssh storageadmin@192.168.1.20
~~~

首次连接确认的是 B 的主机身份。输入 Linux 用户密码时，终端通常不会显示星号，这是正常行为。

官方安装资料见文末。本文不提供第三方修改镜像或绕过系统校验的下载地址。

## 4. 更新系统，准备服务目录

**以下命令在当前正在安装的 B 或 C 的 Linux 终端执行。** 每个代码块整体复制；遇到报错先停止，按报错处理后再继续。

~~~sh
sudo apt update
sudo apt install -y ca-certificates curl tar python3 ufw nano util-linux e2fsprogs
~~~

创建专门运行存储服务的系统账号和目录。这不是供人登录的账号：

~~~sh
sudo adduser --system --group --home /srv/seaweedfs --no-create-home seaweedfs
sudo install -d -o seaweedfs -g seaweedfs -m 0750 /srv/seaweedfs
sudo install -d -o root -g seaweedfs -m 0750 /etc/seaweedfs
~~~

检查容量：

~~~sh
df -h /srv/seaweedfs
~~~

看到的可用空间应符合自己的计划。系统盘、附件与同机备份共用这块盘时，要为系统、附件增长、备份和整理空间都留出余量；不能只按当前附件大小选盘。

## 5. 下载并校验 SeaweedFS 4.55

在当前正在安装的 B 或 C 执行：

~~~sh
mkdir -p "$HOME/seaweedfs-install-4.55"
cd "$HOME/seaweedfs-install-4.55"
curl --fail --location --retry 3 --output linux_amd64.tar.gz https://github.com/seaweedfs/seaweedfs/releases/download/4.55/linux_amd64.tar.gz
printf '%s  %s\n' f156c609eeaf9e5fcfeea33fd70411222005f83760aa95893c9d58eff006b45c linux_amd64.tar.gz | sha256sum --check -
~~~

必须看到 linux_amd64.tar.gz: OK 后再继续。摘要不一致时不要解压安装，重新从同一官方版本地址下载并核对。

~~~sh
tar -xzf linux_amd64.tar.gz weed
sudo install -o root -g root -m 0755 weed /usr/local/bin/weed
/usr/local/bin/weed version
~~~

输出应包含 4.55。这里安装的是 Linux amd64 版本，不要选择 arm64、Windows 或 macOS 归档。

## 6. 在每台设备生成对应的专用账号

下面脚本只在每台设备第一次安装时执行。**B 保持 role = 'files'；在 C 执行前，将该行改成 role = 'backup'。** 每台只生成自己的一个账号和一个桶配置。密钥随机生成，账号只能操作自己的桶，没有匿名账号和全局管理员权限。配置已存在时停止，不覆盖正在使用的凭据。

~~~sh
sudo python3 - <<'PY'
import json
import os
import pathlib
import secrets
import shutil

role = 'files'  # B 使用 files；C 必须改为 backup
settings = {
    'files': ('exportdoc-files', 'EDMFILES', 'edm-files'),
    'backup': ('exportdoc-backup', 'EDMBACKUP', 'edm-backups'),
}
if role not in settings:
    raise SystemExit('角色只能是 files 或 backup。')
name, access, bucket = settings[role]
base = pathlib.Path('/etc/seaweedfs')
config_file = base / 's3.json'
notes_file = base / 'connection-notes.txt'
env_file = base / 'storage.env'
if any(file.exists() for file in [config_file, notes_file, env_file]):
    raise SystemExit('配置已存在：停止，未覆盖任何凭据。')

secret = secrets.token_hex(24)
identity = {
    'name': name,
    'credentials': [{'accessKey': access, 'secretKey': secret}],
    'actions': [action + ':' + bucket for action in ['Read', 'Write', 'List', 'Tagging']],
}

os.umask(0o077)
with config_file.open('x', encoding='utf-8') as stream:
    json.dump({'identities': [identity]}, stream, ensure_ascii=False, indent=2)
shutil.chown(config_file, user='root', group='seaweedfs')
config_file.chmod(0o640)
with notes_file.open('x', encoding='utf-8') as stream:
    stream.write('用途: ' + name + '\n存储桶: ' + bucket + '\nAccess Key ID: ' + access + '\nSecret Access Key: ' + secret + '\n')
with env_file.open('x', encoding='utf-8') as stream:
    stream.write('EDM_S3_DIRS=/srv/seaweedfs\nEDM_S3_BUCKET=' + bucket + '\n')
shutil.chown(env_file, user='root', group='seaweedfs')
env_file.chmod(0o640)
print('配置已创建。连接信息保存在 /etc/seaweedfs/connection-notes.txt')
PY
~~~

查看连接信息：

~~~sh
sudo cat /etc/seaweedfs/connection-notes.txt
~~~

分别保存 B 的附件凭据和 C 的备份凭据，并记下设备 IP，放到自己控制的密码管理器或加密离线资料中。不要只保存在 A、B 或 C 的某一台上，也不要放入 Git、聊天群或普通共享目录。后面页面上的 Secret Access Key 填写对应设备生成的一串随机字符。

若复制时漏字符，先重新查看本文件，不要再次运行生成脚本重新制造另一套凭据。

## 7. 限制局域网访问

这一节在 B、C 上分别配置防火墙。把示例网段和 A 的地址换成真实值。若正在远程 SSH 操作，必须先确认 SSH 放行规则覆盖自己的管理电脑；不确定时在该设备的本地键盘执行。

下面示例允许局域网管理电脑通过 SSH 管理当前设备，只允许 A 使用 S3；应用由 A 直接写 C，不要求 B 与 C 互相访问：

~~~sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from 192.168.1.0/24 to any port 22 proto tcp
sudo ufw allow from 192.168.1.10 to any port 8333 proto tcp
sudo ufw enable
sudo ufw status
~~~

本文的 S3 地址使用可信局域网内的 HTTP。不要在路由器上把 8333 或 SeaweedFS 内部端口转发到互联网；跨公网或不可信网络使用时，先配置经校验的 HTTPS／VPN，本文的 HTTP 方式不作为公网部署方案。

B 的其它内部端口不需要给 A 或普通员工开放。本项目由 A 的后端访问 S3，普通用户浏览器不需要持有 S3 密钥。

## 8. 设置开机自动启动

在 B、C 上分别执行下面完整代码块。第 6 节生成的 storage.env 决定该设备的目录和桶，不要把 B 的配置复制到 C。以下配置会写入标准系统服务文件；已有服务先看第 14.3 节，不能丢掉原来多盘、挂载或自定义配置。

~~~sh
sudo tee /etc/systemd/system/seaweedfs.service >/dev/null <<'EOF'
[Unit]
Description=SeaweedFS for ExportDocManager
Wants=network-online.target
After=network-online.target
RequiresMountsFor=/srv/seaweedfs

[Service]
Type=simple
User=seaweedfs
Group=seaweedfs
WorkingDirectory=/srv/seaweedfs
EnvironmentFile=/etc/seaweedfs/storage.env
RuntimeDirectory=seaweedfs
RuntimeDirectoryMode=0750
ExecStart=/usr/local/bin/weed mini -dir=${EDM_S3_DIRS} -master.dir=/srv/seaweedfs -ip=127.0.0.1 -ip.bind=0.0.0.0 -grpc.localSocketDir=/run/seaweedfs -s3.port=8333 -s3.config=/etc/seaweedfs/s3.json -bucket=${EDM_S3_BUCKET} -admin.ui=false -webdav=false -s3.iam=false -s3.port.iceberg=0 -s3.port.lance=0 -volume.index=leveldb -volume.max=0 -s3.concurrentFileUploadLimit=4
Restart=on-failure
RestartSec=5
TimeoutStopSec=180
LimitNOFILE=65536
UMask=0027
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
ReadWritePaths=/srv/seaweedfs /run/seaweedfs

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/seaweedfs.service
sudo systemctl enable --now seaweedfs
sudo systemctl status seaweedfs --no-pager
~~~

应看到 active (running)。初次启动需要创建目录和桶，可稍等再查状态。失败时查看：

~~~sh
sudo journalctl -u seaweedfs -n 100 --no-pager
~~~

这些配置关闭了本项目不需要的管理网页、WebDAV、IAM 管理 API、Iceberg 和 Lance 服务，仍保留 S3 鉴权。B 只创建 edm-files；C 只创建 edm-backups。新建服务默认使用 /srv/seaweedfs 保存数据卷及 Master／Filer 元数据，认证和目录列表在 /etc/seaweedfs。不要另加指向临时目录的 filer.toml。更改数据目录列表不会搬迁元数据，-master.dir 必须继续指向原来完整的元数据位置。

volume.index=leveldb 使用磁盘索引；并行文件上传限制为 4。volume.max=0 让每个数据目录按可用空间自动估算卷数量，并不是无限容量。它们不是整个服务内存的硬上限，也不代表 E5200 吞吐量。实际数据盘的挂载保护按第 14 节配置后再存正式资料。

第一次验收可以重启 B：

使用专用数据盘的首次安装，先按第 14.3 节加入对应的挂载保护（单盘只保留第一盘），再重启；B、C 都完成这个检查后再连接正式应用。

~~~sh
sudo reboot
~~~

重新连接后再次检查 systemctl status seaweedfs，确认它能自动运行。

## 9. 让本项目把附件存到 B

**这一节在本项目的网页界面操作。** 使用系统管理员账号登录 A。

1. 打开“系统管理 → 系统设置 → 运行与数据库”，找到“文件与存储”。也可以使用左侧功能搜索定位该页面。
2. 展开“迁移存储”。
3. “目标类型”选择“S3 对象存储”。
4. 按下表填写。地址里的 IP 必须是 B 的实际局域网地址。

| 页面字段 | 本文示例／填写方法 |
| --- | --- |
| 服务地址 | http://192.168.1.20:8333；只填服务地址，不在后面加桶名 |
| 存储桶 | edm-files |
| 区域 | us-east-1 |
| 对象前缀 | files |
| Access Key ID | EDMFILES |
| Secret Access Key | 第 6 节生成的附件账号密钥 |
| 会话令牌（可选） | 留空；本文使用长期专用凭据 |
| 寻址方式 | 选择“路径式”，不要选择虚拟主机式 |

**A 在 Docker 中运行时，也要填写 B 的局域网 IP。不要填 localhost 或 127.0.0.1，它们会指向 A 的容器自身。** 不需要把 B 的硬盘共享挂载进 A。

5. 点击“核验并迁移”，等待任务完成。已有附件会经过复制和摘要核验后切换，源文件保留；切换期间短暂暂停业务写入，宜选空闲时间。
6. 点击“检查状态”，确认“存储位置”为 S3 · edm-files、“连接状态”为“正常”。
7. 打开一份已有业务记录，下载原附件；再上传一个小图片和一个 PDF，下载后确认内容正确。
8. 在“检查与回收”中执行“检查文件完整性”。正式资料迁入并验收前，不要急着清理原文件或回收空间。

如果需要同时运行正式环境和测试环境，为它们分别创建桶和账号。不要让两个独立应用实例共用同一个在线文件库身份／前缀。

## 10. 设置业务备份，保存恢复资料

只连接 edm-files 还不够：单据、人员、权限和附件关联在 A 的 PostgreSQL 中。要能更换 A，必须同时有应用恢复点。

### 10.1 先设置恢复凭证

1. 打开“系统管理 → 备份与恢复 → 备份计划”。
2. 首次设置“恢复凭证”并再次输入确认，至少 12 个字符；已有凭证时通过“管理恢复凭证”操作。
3. 先保存计划。恢复凭证另存在 A 之外，不能只记在这个页面里。

### 10.2 把恢复点写入独立 C 的备份桶

先在 C 按第 3～8 节完成安装，角色为 backup；确认 C 的 IP 为示例中的 192.168.1.30，实际与 B 分机、分盘。打开应用的“备份位置”，填写：

| 页面字段 | 填写内容 |
| --- | --- |
| 备份存储 | S3／兼容对象存储 |
| S3 端点 | http://192.168.1.30:8333，指向 C，不能照抄附件设备 B 的地址 |
| 区域 | us-east-1 |
| 存储桶 | edm-backups |
| 对象前缀 | recovery |
| Access Key ID | EDMBACKUP |
| Secret Access Key | 勾选“修改 Secret Access Key”后，填写第 6 节在 C 生成的备份账号密钥 |
| 寻址方式与临时凭证 | 展开后选择“路径式”；Session Token 保持未设置 |

点击页面上方“保存计划”，再点击“核验已保存的备份目标”，等它完成。保存前不要点击验证；输入框处于“已保存”状态时不要勾选修改后留空，否则会清除相应密钥。

返回“备份计划”，点击“立即备份一次”。完成后到“恢复点”查看结果，确认不是失败或部分完成。记录“备份计划”里的**恢复仓库编号**。

日常定时备份需要勾选“启用日常灾备”，选择每天／每周及业务时区中的时间，并保存。程序必须在计划时间运行；先确认自动备份成功过一次，再依赖它。

### 10.3 再保留一份独立副本

C 的恢复点可用于 A 损坏，以及 A、B 都不可用的场景。还应定期在“恢复点”点击“下载”，将导出的 .edmpoint 便携恢复文件另存到 D，例如移动硬盘。下载完成后确认文件存在、大小正常，并在隔离环境演练恢复；之后安全断开保管，最好保留一份异地副本。C 上的恢复点包含完整恢复所需的业务数据和附件，不是仅存 B 的文件名或地址。

该便携文件包含完整恢复所需内容并加密；恢复时仍需要导出时使用的恢复凭证。以后轮换仓库恢复凭证，不会自动改写已经导出的旧便携文件。

当前页面选择的是一个主仓库目标；填写 C 不会自动再给 D 生成一份。导出还会在 A 留下受管便携副本，可在“恢复点 → 本机便携副本”中管理；只有已另存到独立介质的文件才算离线副本，不要把 A 的缓存副本算成异机备份。

### 10.4 离线保管清单

把下面这些内容保存在 A、B、C 之外；至少有一份可离线取得：

- 应用安装包／镜像的准确版本，以及部署目录中的配置资料。
- 备份端点、备份桶 edm-backups、前缀 recovery、恢复仓库编号。
- 应用恢复凭证，以及备份 S3 账号和密钥。
- 在线附件端点、桶 edm-files、前缀 files，以及附件 S3 账号和密钥。
- 最近一次实际恢复演练的日期和结果；如有 .edmpoint，注明它对应的恢复凭证。
- B、C 各自硬盘的型号／序列号／UUID、挂载路径，以及第 14 节每次加盘后的目录列表和服务配置。

这里的“保存资料”不等于把明文密码放进公共文档。本文中的表格可作为记录格式，真实密码请单独私密保存。

### 10.5 已经按旧手册把备份桶建在 B，如何改

1. 保留 B 上的旧备份桶和它的仓库编号、端点、凭据，不直接删除或改名。
2. 在独立 C 创建备份服务和新桶，按第 10.2 节修改应用的主备份位置并保存、核验。
3. 在 C 完成一次新备份，记录页面实际显示的恢复仓库编号，并下载一份到 D；修改端点不会自动迁走 B 的历史恢复点。
4. 用 C 的恢复点在隔离环境完成解锁、预检和恢复，检查旧附件与新上传。确认所需历史点另有副本后，再按保留政策处理 B 的旧备份。

不需要修改 B 的在线附件桶，也不要为迁移备份而重新生成附件账号或初始化文件库。

## 11. A 坏了，换新设备接回原 B

**可以这样恢复。本项目已经对 SeaweedFS、RustFS 分别实测通过新数据库／新数据目录接回原库，恢复后原附件和新上传均正常。** 可恢复的是成功恢复点对应的业务状态；之后尚未进入备份的记录不保证恢复。

1. 让旧 A 断电或断网，确保它不能自行重连继续写入。保留 B 原数据，不要重新初始化桶、改前缀或删除文件库标记。
2. 在新 A 安装已验收的同版本项目程序和 PostgreSQL 18，使用新的数据目录／数据库。安装方法见[Docker 部署指南](./Docker容器部署与启动指南.md)。不要从旧 PostgreSQL 数据目录挑几个文件手工拼回。
3. 新 A 的 IP 改变时，在 B、C 分别添加新 A 的访问规则，例如：

~~~sh
sudo ufw allow from 192.168.1.11 to any port 8333 proto tcp
~~~

4. 在新 A 的**镜像部署目录**中进入维护模式。该目录应含本次部署生成的 compose 配置和 .env；不要在任意目录执行：

~~~sh
docker compose stop application
docker compose --profile maintenance up -d maintenance
~~~

5. 在新 A 本机浏览器访问 http://127.0.0.1:5189/#/maintenance。如果新 A 没有桌面，可从管理电脑建立 SSH 隧道，然后在管理电脑浏览器访问同一地址：

~~~text
ssh -N -L 5189:127.0.0.1:5189 storageadmin@192.168.1.11
~~~

此处 SSH 用户必须换成**新 A 的管理用户**。该终端保持打开。维护端口默认只绑定回环地址，不需要公开给整个网络。

6. 在新 A 的部署目录读取一次性维护凭据。镜像部署入口默认生成 config/maintenance/maintenance-token.txt；把内容填写到页面“部署端一次性凭证”，点击“进入维护”。源码脚本部署的文件位于其原 NATIVE_RUNTIME_ROOT，下述相对路径不适用时按[服务器恢复指南](./服务器备份迁移与恢复指南.md)查找。

~~~sh
cat config/maintenance/maintenance-token.txt
~~~

7. 恢复源选择“S3 仓库”；填写离线保存的恢复仓库编号、应用恢复凭证，以及 **C 的**端点 http://192.168.1.30:8333、edm-backups、recovery 和备份账号密钥；区域为 us-east-1，寻址为路径式。
8. 确认“旧业务实例已停止并隔离”，点击“解锁仓库”，选择需要的恢复点。
9. “附件恢复方式”选择“接回完好的原文件库”。B 地址和凭据仍有效时不需要重新搬运全部附件；程序恢复原配置并核验原库身份和对象。
10. B 的访问地址或凭据变化时，展开“重签 S3 访问凭据（可选）”，填写仍指向**同一个真实文件库**的新连接信息。一个新建空桶不能冒充原 B。
11. 点击“完整预检”。只在预检成功后点击“执行恢复与切换”。执行过程中不要关闭服务或强行断电；显示完成后继续下一步。
12. 在新 A 的部署目录执行：

~~~sh
docker compose stop maintenance
docker compose up -d --no-deps --wait application
~~~

13. 使用恢复后的账号登录。抽查单据、人员权限、旧图片、旧 PDF，再新增附件并下载。旧登录会话失效后重新登录属于预期行为。
14. 重新确认自动备份设置和离线副本。核验成功后再处理旧 A，不要让旧 A 与新 A 同时作为业务写入实例运行。

如果 B 也坏了，但 C 完好，就继续从 C 解锁恢复点，在第 9 步选择重建到本地或新 S3。不要选择“接回完好的原文件库”。若 C 也不可用，使用下一节 D 中的便携文件。只有附件桶、没有数据库及应用恢复点，不能完整恢复业务。

### C 也不可用，使用 D 中的 .edmpoint

先按上面的步骤准备新 A 并停止业务服务。以镜像生成的默认部署目录为例，将自己导出的便携文件放入 data/Recovery/Inbox；以下文件名需要改成真实文件名，两个 install 命令在新 A 的部署目录执行：

~~~sh
sudo install -d -o 10001 -g 10001 -m 0750 data/Recovery/Inbox
sudo install -o 10001 -g 10001 -m 0640 /mnt/edm-backup/你的备份.edmpoint data/Recovery/Inbox/recovery.edmpoint
~~~

进入独立维护页面后：

1. “恢复源”选择“登记目录或移动盘”，展开“从便携文件读取”。
2. “维护收件目录中的文件名”填写 recovery.edmpoint，不填写任意绝对路径。
3. 填写该文件导出时的恢复凭证；恢复仓库编号可留空，由文件读取。确认旧实例已经隔离后解锁。
4. 选择恢复点；附件恢复方式选择重建到本地，或填写一个全新的 S3 目标。空间不足时先准备足够的目标空间。
5. 完整预检、执行恢复；完成后停止 maintenance，再启动 application，并核对旧数据和新上传。

使用自行修改过挂载位置的部署时，先确认实际 DataRoot 对应的宿主目录，不照搬 data 路径。该便携文件应由本项目下载／导出，普通数据库 dump 或手工改扩展名的 ZIP 不能替代它。

## 12. B、C 的停机数据备份与更换

日常优先使用 C 上的应用恢复点和 D 中的便携副本。下面以 B 为例，备份 SeaweedFS 的完整数据和配置；C 可采用相同方法，但须另用 C 的归档文件名和全部盘清单。这不是操作系统整盘镜像，新机器仍需安装 Linux。

### 12.1 停写后备份 B

先在 A 的部署目录停止 application，并确认 maintenance 也没有运行；停止其它读写该存储服务的工具。然后在要备份的 B（或 C）执行：

~~~sh
sudo systemctl stop seaweedfs
sudo systemctl is-active seaweedfs
~~~

结果应为 inactive。准备并挂载独立备份盘到 /mnt/edm-backup，使用下列检查确认它确实是挂载点：

~~~sh
mountpoint /mnt/edm-backup
df -h /srv/seaweedfs /mnt/edm-backup
~~~

不是挂载点、空间不足、或备份盘与源数据实际在同一块盘上时，不继续。备份输出不能位于即将打包的数据目录中。先查看 /etc/seaweedfs/storage.env；**多盘必须逐个确认挂载，并把全部目录加入下列 tar 命令**，不能只保存第一块盘。

以下是 B 使用两块盘的例子；单盘删去 srv/seaweedfs-disk2，三盘则再加 srv/seaweedfs-disk3。检查命令也使用相同盘清单；原服务数据放在系统目录、没有独立挂载的第一项按实际情况核实。另用外部 filer.toml／元数据数据库的部署不适用此归档清单。

~~~sh
findmnt --mountpoint /srv/seaweedfs
findmnt --mountpoint /srv/seaweedfs-disk2
df -h /srv/seaweedfs /srv/seaweedfs-disk2 /mnt/edm-backup
~~~

核对上面的两块源盘均已挂载，再执行。tar 出错时此代码块会停止，不把不完整归档当作成功备份：

~~~sh
(
set -eu
EDM_BACKUP_FILE="/mnt/edm-backup/seaweedfs-B-$(date +%Y%m%d-%H%M%S).tar"
sudo tar -C / -cpf "$EDM_BACKUP_FILE" srv/seaweedfs srv/seaweedfs-disk2 etc/seaweedfs etc/systemd/system/seaweedfs.service etc/systemd/system/seaweedfs.service.d usr/local/bin/weed
sudo sha256sum "$EDM_BACKUP_FILE" | sudo tee "$EDM_BACKUP_FILE.sha256"
)
~~~

上例包含第 14 节创建的 seaweedfs.service.d 挂载保护配置；从未创建该目录的单盘部署删除对应参数。检查归档清单完整后，启动 B（或 C），确认服务正常，再启动 A；不要只看管道最后一条命令的退出码判断打包是否成功：

~~~sh
sudo systemctl start seaweedfs
sudo systemctl status seaweedfs --no-pager
~~~

这份 tar 包包含 S3 密钥，**tar 本身不加密**，请使用私密／加密介质保管。此操作保护整个数据目录和元数据；不要仅复制 .dat 文件，也不要把服务运行中直接复制文件夹当作一致性备份。

### 12.2 在全新的 B 上还原

此流程只用于新的、尚未投入使用的目标机器。旧设备保持停止；新设备安装相同 Linux 环境、建立 seaweedfs 用户，但先不要启动服务。先按第 14 节把新机器所有目标盘挂载到对应路径并更新 UUID；不能先解压到空挂载目录，再用硬盘遮住这些文件。

1. 接入备份盘，核对 tar 的 SHA-256 与保存的摘要一致。摘要文件可能包含旧机器的绝对路径，挂载路径变化时手工对比两边的 64 位摘要即可。
2. 用 sudo tar -tf 查看完整清单，核对包含全部数据盘、元数据和配置，且只有预期路径。以下是两盘例子，文件名和盘清单须与备份时一致：

~~~sh
(
set -eu
sudo tar -xpf /mnt/edm-backup/seaweedfs-B-实际日期.tar --no-same-owner -C / srv/seaweedfs srv/seaweedfs-disk2 etc/seaweedfs etc/systemd/system/seaweedfs.service etc/systemd/system/seaweedfs.service.d usr/local/bin/weed
sudo chown -R seaweedfs:seaweedfs /srv/seaweedfs /srv/seaweedfs-disk2
sudo chown root:seaweedfs /etc/seaweedfs /etc/seaweedfs/s3.json /etc/seaweedfs/storage.env
sudo chmod 0750 /etc/seaweedfs
sudo chmod 0640 /etc/seaweedfs/s3.json /etc/seaweedfs/storage.env
sudo chmod 0600 /etc/seaweedfs/connection-notes.txt
)
~~~

3. 每条命令成功后，核对 storage.env、全部挂载点及挂载保护配置。设置与第 7 节相同的防火墙和地址保留；旧设备已隔离时，新设备可接替原 IP。重新加载服务并启动：

~~~sh
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/seaweedfs.service
sudo systemctl enable --now seaweedfs
sudo systemctl status seaweedfs --no-pager
~~~

4. 启动 A。换 B 时核验附件连接、完整性、旧附件下载和新上传；换 C 时核验备份目标、解锁旧恢复点，并新建一次备份和隔离恢复演练。
5. 不要删除原备份，直到上述检查及另一份独立备份都完成。

该 B 整机停机打包流程尚未在实际 E5200 上执行；已完成的项目恢复验收是应用恢复点、接回原 S3、重建到本地／新 S3。第一次正式使用前，建议在空测试设备做一次本节演练。

若改用 RustFS，不能把 SeaweedFS 的原始磁盘文件直接交给 RustFS。使用本项目“迁移存储”或从应用恢复点“重建到新 S3”；两种厂商间的对象迁移已经实测。

## 13. 常见问题怎么处理

| 现象 | 先检查什么 | 怎么处理 |
| --- | --- | --- |
| 连接超时／连接被拒绝 | B 是否开机、IP 是否变化、seaweedfs 是否 active、防火墙是否放行 A 的真实来源 IP | 先修正服务和网络，不要重复初始化文件库 |
| 在 Docker 中填了 127.0.0.1 后失败 | 该地址指向 A 的应用容器 | 改为 B 的局域网 IP |
| 浏览器直接打开 S3 地址显示 AccessDenied | 没有携带 S3 签名 | 对受保护的桶属预期现象；从项目页面用正确凭据核验 |
| 403／签名不匹配 | 附件和备份密钥是否混用；是否复制完整；系统时间和区域是否正确 | 核对对应账号、us-east-1、路径式；检查 timedatectl status，不要关闭鉴权 |
| 提示存储桶不存在 | 桶名是否拼错；启动日志是否完成建桶 | 使用 edm-files／edm-backups；不要把桶名拼进服务地址 |
| 提示库身份不符 | 是否改了 bucket／prefix、连接到另一台 B 或空目录 | 找回原库；更换库通过正式迁移或重建流程 |
| B 离线后不能上传 | 当前正式文件库在 B | 恢复 B 和网络；程序不会自动写回 A 形成两套分散数据 |
| 备份显示失败／部分完成 | 任务详情里的具体原因、空间、凭据、存储连接 | 按任务提示检查；先查看已有恢复点和回执，不盲目重复提交 |
| 恢复点存在但解锁失败 | 恢复仓库编号、应用恢复凭证及 S3 访问凭据 | 三者分别核对；S3 密钥不能替代应用恢复凭证 |
| 主设备坏了但没有备份 | 是否还有完整数据库、应用恢复点或 .edmpoint | 仅靠附件桶不能恢复单据、权限和关联；保留原盘再处理 |
| 磁盘空间不下降 | 旧副本、应用保留策略、SeaweedFS 内部整理 | 先通过应用检查和受控回收，不在桶或卷目录手删文件 |
| 新盘装好但容量未加入 | UUID 挂载、storage.env 的目录列表、服务是否重启、日志是否加载新目录 | 按第 14 节逐项核验；只插上硬盘或建目录不会自动加入 |
| 新盘暂时没有附件文件 | 是否还在使用原有未满的数据卷 | 加盘不会自动搬动旧卷；等待新卷分配，不手工搬动 .dat／.idx |
| B、C 都填了同一地址 | 是否实际上仍是同机双桶 | 将备份目标改到独立 C，完成新备份和恢复演练后再处置旧副本 |
| 服务启动失败 | journalctl 中的端口占用、目录权限、配置错误 | 按具体错误处理；不要给全部目录 chmod 777 |

常用检查命令，均在 B 执行：

~~~sh
sudo systemctl status seaweedfs --no-pager
sudo journalctl -u seaweedfs -n 100 --no-pager
df -h /srv/seaweedfs
timedatectl status
sudo ufw status
~~~

账号轮换时，附件账号在 B、备份账号在 C：先在对应设备的配置中为原身份增加新凭据并重启服务，再在应用对应页面更新和核验；保留旧凭据到新凭据确认可用后再删除。附件凭据入口为“更新存储凭据 → 校验并更新凭据”，备份凭据在“备份位置”修改后保存并核验。不要重新生成整个配置覆盖旧身份。

## 14. 多块硬盘共用一个桶，以及以后加盘

### 14.1 先理解加盘方式

**可以让 B 的多块硬盘共同承载同一个 edm-files 桶；C 也可用同样方式扩展 edm-backups。** 应用仍填写原端点、桶名、前缀和凭据，不需要修改本项目代码或逐盘创建新桶。

SeaweedFS 把对象放进数据卷，再把数据卷分配到配置的数据目录。每块盘独立使用 ext4 和固定挂载点，不要求把盘先合并成 RAID、LVM 或一个操作系统文件系统。只在同一分区多建几个目录不会增加真实容量。本文按下表命名：

| 用途 | 固定路径 | 是否加入目录列表 |
| --- | --- | --- |
| 第一块数据盘 | /srv/seaweedfs | 是；本文也把 Master／Filer 元数据保留在这里 |
| 第二块数据盘 | /srv/seaweedfs-disk2 | 是 |
| 以后第三块数据盘 | /srv/seaweedfs-disk3 | 安装、挂载并核验后再加入 |

不同容量的盘可以一起使用，但总可用容量受卷分配、元数据、预留空间等影响，不等于硬盘标称容量简单相加。volume.max=0 会对各目录估算可用卷数；**这套配置不建立冗余副本**。某块盘损坏会影响放在它上面的对象；第一块盘的 Filer 元数据丢失还可能使整个桶无法列出文件。加盘不能替代独立 C 和离线 D。

以后可以继续加盘，需要更新配置并重启，硬件不支持热插拔时还要关机接盘。不要把“可扩容”理解为“插上就自动加入”或“全程不停机”。**2026-11-29 实测补充：4.55 的 mini 会把完整逗号目录列表用于 Admin／worker 路径，Windows 上因此退出，Linux 上也不能把该路径当作正确受管目录。单盘继续使用第 8 节；多盘按第 14.3 节改用同版本 weed server，显式保留 Master／Filer 元数据位置。** 单 Master mini 还限制了独立 Volume 服务的接入，不要另起 weed volume 进程作为扩盘办法。需要多主机、不中断扩容时应另行设计并验收分离部署。

### 14.2 安装新盘并固定挂载

以下以 B 的第二块盘为例。首次安装的第一块盘把路径换成 /srv/seaweedfs；第三块盘换成 /srv/seaweedfs-disk3；C 在自己的机器上执行。

1. 已投入使用时，先确认 C 有最新的成功恢复点和 D 的独立副本，通知用户进入维护时段。停止 A 的业务和维护写入，再停止 B 的 seaweedfs。需要关机接 SATA 硬盘时，正常关机、断电安装后再开机，不在不支持热插拔的老主板上带电插盘。扩容完成前暂不恢复 A。
2. 在 B 核对硬盘型号、容量、序列号及已有分区，找到确切的新盘。不要按 sdb／sdc 的顺序猜，因为这些名字可能变化：

~~~sh
lsblk -o NAME,SIZE,MODEL,SERIAL,FSTYPE,UUID,MOUNTPOINTS
ls -l /dev/disk/by-id/
~~~

3. **只有确定是可清空的新盘才做分区和格式化；这两步会破坏目标盘／分区的原内容。** 已有 ext4 数据分区的盘跳过这两条命令。下列中文部分必须换成刚核对的真实 ID；整盘 ID 不带 -part1，分区 ID 通常带 -part1：

~~~sh
sudo cfdisk /dev/disk/by-id/替换为确认过的新硬盘ID
~~~

在 cfdisk 中再次检查顶部显示的设备和容量；全新盘选择 GPT，选择空闲空间 New，按需要使用整盘容量，分区类型为 Linux filesystem，最后 Write、输入 yes、Quit。退出后重新运行 lsblk，确认新分区属于所选新盘，再格式化该分区：

~~~sh
sudo mkfs.ext4 -L EDM_DATA_2 /dev/disk/by-id/替换为新建分区ID
sudo blkid /dev/disk/by-id/替换为新建分区ID
~~~

4. 记下 blkid 输出的 UUID。创建空挂载点、备份并编辑 fstab：

~~~sh
sudo mkdir -p /srv/seaweedfs-disk2
sudo cp -a /etc/fstab "/etc/fstab.edm-$(date +%Y%m%d-%H%M%S)"
sudo nano /etc/fstab
~~~

在文件末尾加入一行，UUID 换成新分区的实际值。Nano 用 Ctrl+O、回车保存，Ctrl+X 退出。不要删除原有系统盘条目；不要给同一盘重复添加条目。

~~~text
UUID=替换为实际UUID /srv/seaweedfs-disk2 ext4 defaults,noatime 0 2
~~~

5. 挂载并检查；findmnt 的来源／UUID 必须与新盘一致，不能只确认目录存在。**已有数据的 /srv/seaweedfs 不能直接挂一块空盘遮住它**；这种第一盘迁移应先停机、完整复制并核验所有数据与元数据，或在新设备按第 12 节恢复。本节不执行旧数据搬迁。

~~~sh
(
set -eu
sudo systemctl daemon-reload
sudo mount /srv/seaweedfs-disk2
findmnt --mountpoint /srv/seaweedfs-disk2
df -h /srv/seaweedfs-disk2
sudo chown seaweedfs:seaweedfs /srv/seaweedfs-disk2
sudo chmod 0750 /srv/seaweedfs-disk2
sudo -u seaweedfs test -w /srv/seaweedfs-disk2
)
~~~

最后一条命令成功时没有输出。确认挂载成功后才改权限；未挂载时不要把系统盘上的空目录误当成新盘。

### 14.3 把新盘加入同一个存储服务

先按第 12 节保存完整存储副本，并备份 /etc/seaweedfs、服务文件及已有 seaweedfs.service.d 配置。改用 server 前记录原来的 master.volumeSizeLimitMB：查看 /srv/seaweedfs/mini.options 与 systemctl cat seaweedfs，显式启动参数优先。server 不自动读取 mini.options。若两处均没有值，先从旧服务日志确认，不能猜测；只有全新空服务可自行选择明确值，例如 128。不要覆盖 s3.json 或重新生成密钥。

~~~sh
sudo systemctl stop seaweedfs
sudo nano /etc/seaweedfs/storage.env
~~~

B 的两盘配置如下；C 的第二行使用 EDM_S3_BUCKET=edm-backups。路径按逗号分隔、不要加空格，第一项始终保留原目录。最后一行必须替换为刚确认的原卷大小；128 仅为新空服务示例：

~~~text
EDM_S3_DIRS=/srv/seaweedfs,/srv/seaweedfs-disk2
EDM_S3_BUCKET=edm-files
EDM_S3_VOLUME_MB=128
~~~

如果是按 11 月 28 日旧手册安装的服务，可能没有 storage.env。新建这个不含密码的文件后，在原服务 [Service] 加入第 8 节的 EnvironmentFile。下方 override 将启动命令改为 server -filer -s3，原有鉴权、元数据和卷文件继续使用。server 没有 mini 的 -bucket 参数；扩盘前须已按第 8 节单盘启动并建立原桶，切换后检查原桶仍存在。旧恢复点仍按第 10.5 节保留。

如果曾自定义元数据目录或 filer.toml，必须保留它的真实位置，不能照抄 -master.dir 初始化一套空元数据。示例保留 mini 的默认 Volume 端口 9340；原服务使用了其它端口时，继续沿用原端口。mini.options、Filer 数据库和密钥文件也不要因加盘而删除。

下面增加两盘的服务保护。AssertPathIsMountPoint 要求每个指定数据盘真实挂载；RequiresMountsFor 建立启动依赖；ReadWritePaths 允许受限服务写入新增路径。

~~~sh
sudo chown root:seaweedfs /etc/seaweedfs/storage.env
sudo chmod 0640 /etc/seaweedfs/storage.env
sudo install -d -o root -g root -m 0755 /etc/systemd/system/seaweedfs.service.d
sudo nano /etc/systemd/system/seaweedfs.service.d/storage.conf
~~~

在 storage.conf 写入下列完整内容。**示例假定两条路径分别是已挂载的数据盘。** 第一项仍在系统盘上的旧部署，只删除 AssertPathIsMountPoint=/srv/seaweedfs 那一行；保留新盘的断挂载保护。专用单盘部署只保留自己的路径。

~~~ini
[Unit]
RequiresMountsFor=/srv/seaweedfs /srv/seaweedfs-disk2
AssertPathIsMountPoint=/srv/seaweedfs
AssertPathIsMountPoint=/srv/seaweedfs-disk2

[Service]
ExecStart=
ExecStart=/usr/local/bin/weed server -filer -s3 -master.peers=none -dir=${EDM_S3_DIRS} -master.dir=/srv/seaweedfs -master.volumeSizeLimitMB=${EDM_S3_VOLUME_MB} -volume.port=9340 -ip=127.0.0.1 -ip.bind=0.0.0.0 -grpc.localSocketDir=/run/seaweedfs -s3.port=8333 -s3.config=/etc/seaweedfs/s3.json -s3.iam=false -s3.port.iceberg=0 -s3.port.lance=0 -volume.index=leveldb -volume.max=0 -s3.concurrentFileUploadLimit=4
ReadWritePaths=/srv/seaweedfs /srv/seaweedfs-disk2 /run/seaweedfs
~~~

检查并启动：

~~~sh
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/seaweedfs.service
sudo systemctl start seaweedfs
sudo systemctl status seaweedfs --no-pager
sudo journalctl -u seaweedfs -n 100 --no-pager
~~~

必须确认 active (running)、没有新目录权限或挂载错误，并持续观察至少三分钟，不能只看到 S3 端口短暂响应便判定通过。挂载断言失败时修正硬盘／fstab，不删除保护来强行启动。这项保护检查启动时的挂载，不能保证运行中硬盘突然掉线仍可用；运行中掉盘应停止写入并处理故障。

### 14.4 核验扩容，以后再加第三块盘

在 B 检查各盘容量和 SeaweedFS 内部卷清单，内部端口仍只供本机使用：

~~~sh
df -h /srv/seaweedfs /srv/seaweedfs-disk2
printf 'volume.list\n' | /usr/local/bin/weed shell -master=127.0.0.1:9333 -filer=127.0.0.1:8888
~~~

恢复 A 的业务服务后，在本项目检查文件库状态、完整性、旧附件下载，再上传和下载新附件；C 扩容后则核验目标、新建恢复点，并执行隔离恢复演练。B 扩容不需要点击“迁移存储”或改桶名，C 扩容不需要改恢复仓库编号。

新增硬盘在服务加载后提供新卷的存放空间；**已有对象不会自动搬到新盘，也不保证紧接着的一次上传就在新盘上。** 原来的可写卷可能还没有用完，新卷分配时才会利用新增空间。不要为了看到容量均衡而在文件管理器中移动、删改 .dat／.idx／.vif 等文件，也不要对业务库随意执行卷迁移、删除命令。

以后加入第三块盘，重复第 14.2 节，再完成以下四项即可：

1. storage.env 的 EDM_S3_DIRS 末尾追加 ,/srv/seaweedfs-disk3，保留原两项和原顺序。
2. storage.conf 的 RequiresMountsFor、ReadWritePaths 都追加该路径，并新增 AssertPathIsMountPoint=/srv/seaweedfs-disk3。
3. 第 12 节停机归档与还原清单、离线记录同步加入第三盘；只备份第一盘会遗漏附件。
4. 重新加载、重启并核验旧附件和新上传。不更改桶、前缀、元数据目录和凭据。

加盘不等于退盘。有数据的旧盘不能从列表删除后拔走；更换损坏盘、缩容或迁移到另一厂商，应使用完整应用恢复／正式迁移并独立验收。

本批在 Windows 使用同一物理盘上的三个目录实际运行 4.55 server，确认同一附件桶和备份桶的卷分布于各目录，并运行应用上传、跨厂商迁移及恢复验证。另完成单盘 mini 保存对象、停机切换双目录 server、核对原对象摘要并新增对象的测试，服务地址、桶和凭据保持不变。这是 S3 接口与多目录验收，不是 Linux systemd、多块真实硬盘、拔盘或断电验收。RustFS 1.0.7 明确拒绝用同一物理盘的多个目录构造纠删码盘组，本批保留其保护并使用单盘进行接口验收。

## 15. 第一次投入使用前的核对表

- [ ] B、C 是独立设备和数据盘，两台重启后 SeaweedFS 都自动运行。
- [ ] B 的附件账号只使用 edm-files，C 的备份账号只使用 edm-backups；没有匿名公开读写。
- [ ] A 的“文件与存储”显示正常，旧附件和新上传都能下载。
- [ ] 已成功生成应用恢复点，并在 A 之外保存恢复仓库编号、恢复凭证及访问凭据。
- [ ] 主恢复点实际写到 C，至少一份完整恢复资料和对应凭据位于 A、B、C 之外，可离线取得。
- [ ] 每个数据盘 UUID、挂载点、服务目录列表一致；数据盘未挂载时服务拒绝启动。
- [ ] 加盘后的全部数据目录、Master／Filer 元数据和服务配置均进入停机归档清单。
- [ ] 已用隔离的新 A／新库做一次恢复演练，核对业务记录、权限、旧附件和新上传。
- [ ] 知道当前恢复点的时间；可以接受从该时间到故障时刻之间尚未备份的数据损失范围。

本文按固定版本官方参数与项目当前界面编写。11 月 28 日完成账号权限和四条 PostgreSQL＋S3 应用恢复路径；11 月 29 日额外用真实 SeaweedFS 4.55 Windows 进程完成单目录写入、追加第二目录、同桶新卷分配、重启后 17 个对象摘要核验。扩容测试为同一文件系统上的隔离目录，且为触发分配使用了小卷与测试卷增长；不代表实际多硬盘、Linux 安装／systemd／防火墙、E5200 掉电或不停机扩容已经验收。正式设备必须按上表完成自己的演练。

## 官方资料与项目资料

- [SeaweedFS 4.55 官方发行与下载](https://github.com/seaweedfs/seaweedfs/releases/tag/4.55)
- [该版本 mini 命令及持久化参数](https://github.com/seaweedfs/seaweedfs/blob/4.55/weed/command/mini.go)
- [该版本多目录与每目录卷数处理](https://github.com/seaweedfs/seaweedfs/blob/4.55/weed/command/volume.go)
- [该版本 server 组合启动与 Filer 元数据目录](https://github.com/seaweedfs/seaweedfs/blob/4.55/weed/command/server.go)
- [systemd 挂载依赖及路径断言](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html)
- [fstab 固定 UUID 挂载说明](https://man7.org/linux/man-pages/man5/fstab.5.html)
- [SeaweedFS S3 凭据与桶权限说明](https://github.com/seaweedfs/seaweedfs/wiki/S3-Credentials)
- [SeaweedFS 数据备份说明](https://github.com/seaweedfs/seaweedfs/wiki/Data-Backup)
- [Debian 官方下载](https://www.debian.org/distrib/)
- [Debian 13 amd64 安装手册](https://www.debian.org/releases/trixie/amd64/)
- [Debian 13 安装器账号、分区及软件选择](https://www.debian.org/releases/trixie/amd64/ch06s03.en.html)
- [本项目存储选型与实测证据](./局域网附件存储选型与接入.md)
- [本项目服务器备份迁移与恢复指南](./服务器备份迁移与恢复指南.md)
- [本项目 Docker 部署与启动指南](./Docker容器部署与启动指南.md)
