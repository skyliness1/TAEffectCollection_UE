# UE 5.8 × Blender 工程规范

**DS_AITA_Lab　|　TAEffectCollection　|　v2.0　|　TASK-002**

同一片海岸高地既是作品场景，也是长期 TA 测试场。先按包路径确定治理层级，再决定 TASK-003 校验范围。下文的网格、贴图、灯光和帧时标准是正式制作与联调基线，允许按效果记录偏离原因和替代测试。

## 弹性分级治理

### Tier 1　硬性互操作底线 · Hard Interop Guardrails

仅以下四项阻断相应操作。其余质量检查提供制作建议和回归依据。

- **交换空间**　跨工具传递时按第 3 节执行 m → cm、+X 前、+Z 上与一次手性转换。允许模拟内部用自己的单位，在接口处转换。
- **版本库隔离**　按第 1 节分离 Git 源码与 SVN 二进制。实验用 UE 包同属 SVN 范围，和库外生成草稿分开。
- **显存上限**　基准机上进程专用显存峰值 ≤ 10 GB，含实验临时资源。预估超限先降体素分辨率、驻留帧或实例数，再运行。其他性能数值按第 6 节记录。
- **正式包识别**　仅对 `/Game/DS_AITA/` 下的正式资产执行第 2 节分类前缀与自动化识别规则。路径先按完整目录段识别 `Experiments/`，直接跳过生产命名扫描，避免误拦第三方资源。

### Tier 2　开放式 TA 效果实验室 · Open Effect Sandbox

在 `/Game/DS_AITA/Experiments/<EffectName>/` 自由组织测试关卡、材质、蓝图、数据和第三方示例。可直接试验自定义 Shader、体积云与流体天气、DLSS 5 神经 Pass（按实际可用环境）、风格化 / NPR 或第三方技术 Demo。保留引擎可用的原名和目录，**无需生产前缀、固定 LOD、Nanite、UV、碰撞或帧时验收**。建议独立地图或可卸载 Data Layer，复用正式场景作背景，正式地图保持可单独加载。

例如在 `Experiments/FjordMist/` 给同一河口叠加局部雾带，借用 [MPC 契约](MPC_GlobalWorldState_Contract.md) 的空闲扩展槽控制卷动。退出时释放槽位并恢复背景天气。实验也可自带私有材质参数与模拟器。

**转正清单（Graduation Checklist）**　准备复用时按适用性勾选，无关项可跳过。

- [ ] 明确目标包、依赖和授权来源，用编辑器迁移、重命名并检查正式包不依赖实验目录。
- [ ] 复核交换尺度、轴向和前缀。按用途选测 LOD / Nanite、碰撞、遮罩和重导入。
- [ ] 记录扩展槽归属或迁入稳定接口，回放一次启停和天气过渡，检查卸载后无残留。
- [ ] 附机位、原生对照、峰值显存和帧时增量，说明适用场景及降级开关。

## 1　工程与版本边界

| 管理方式 | 根目录 | 责任与交付 |
|---|---|---|
| Git | `Source/`、`Shaders/`、`Config/`、`Plugins/`、`Tools/`、`ProjectManagement/`、`Docs/`、`TAEffectCollection.uproject` | C++、着色器、配置、插件源码、工具与规范。PM 维护看板、评测矩阵及提交 |
| 本地 SVN | `ArtSource/01_Concept/`、`02_Terrain/`、`03_Environment/`、`04_VFX_Weather/`、`05_Characters/`（均相对 ArtSource） | 概念、地形、环境、天气特效、角色。每项用资产名建目录，保留源文件、发布交换文件及 manifest.json，按 PM schema 校验 |
| 本地 SVN | `Content/DS_AITA/` | 正式与实验 .uasset、.umap，UE 包名根为 `/Game/DS_AITA/`。二进制资产编辑前协调锁定 |
| 不入版本库 | `AI_Sandbox/` | 生成、筛选和废案。通过授权与溯源审核后才可复制定稿到正式源资产区，运行时不得直接引用沙箱 |

Runtime 模块沿用 `TAEffectCollection`。现有默认地图为 `/Game/LevelCollections/LookDev/BasicLookDev_Lumen`，不随命名空间迁移。渲染基线取自 DefaultEngine.ini，Windows DX12 / SM6、Lumen GI 与反射、VSM、Mesh Distance Fields、Skin Cache、光追支持开启，静态光照与 Substrate 关闭。光追可用性和实际路径在目标机记录。项目着色器按 `/Project/ExampleCustom.usf` 引入，沿用 TA 前缀与 include guard。共享环境消费端只读 [MPC 契约](MPC_GlobalWorldState_Contract.md)，WuWaRenderCore 编码与描边接口保留。

### 1.1　包路径

以下为新资产落位示例，不代表已创建对应包。UE 软引用采用包名加同名对象后缀，如 `/Game/DS_AITA/Maps/L_Highland.L_Highland`。磁盘路径只在文件工具侧添加扩展名。

| 目录 | 细分 | 包名示例 |
|---|---|---|
| Maps | 主世界、测试地图 | `/Game/DS_AITA/Maps/L_Highland` |
| Environments | 按下表分区，跨区共用件可放 Shared | `/Game/DS_AITA/Environments/Observatory/SM_Station_Window_200` |
| Materials | Masters、Instances、Functions，公共集合放根层 | `/Game/DS_AITA/Materials/MPC_GlobalWorldState` |
| Textures | 按生物群落或材质族组套 | `/Game/DS_AITA/Textures/Basalt/T_Basalt_001_ORM` |
| VFX | Niagara、Volumes、Decals | `/Game/DS_AITA/VFX/Niagara/NS_Rain_Splash` |
| Weather | Sky、Clouds、Cells、Profiles | `/Game/DS_AITA/Weather/Profiles/DA_WeatherProfile_SeaMist` |
| Characters | 角色名下 Mesh、Rig、Animation、Materials | `/Game/DS_AITA/Characters/Courier/Mesh/SK_Courier` |
| Blueprints | World、Interaction、通用组件 | `/Game/DS_AITA/Blueprints/World/BP_WorldStateManager` |
| PCG | Graphs、Subgraphs、生成规则 | `/Game/DS_AITA/PCG/Graphs/PCG_BasaltScatter` |
| LookDev | Neutral、Calibration、灯光标定 | `/Game/DS_AITA/LookDev/Calibration/SM_Calib_1mCube` |

### 1.2　海岸高地分区

以下目录相对 `/Game/DS_AITA/`，可按地貌、季节与试验继续扩展。Textures 与 PCG 可沿用相同分区名。

| 目录 | 资产与空间关系 | 联调观察点 |
|---|---|---|
| `Environments/Permafrost/` | 高海拔永冻雪峰、冰川源头 | 山帽云、永久雪底与季节雪线 |
| `Environments/ValleyCanyon/` | 深切冰川谷、峡壁与谷底 | 谷底逆温雾、纵深消光 |
| `Environments/BorealForest/` | 茂密亚寒带针阔混交林 | 林隙光、分层风、积雪和秋色 |
| `Environments/MountainLake/` | 山间湖泊、背风浅滩 | 镜面反射、冻膜与浮冰 |
| `Environments/Tundra/` | 北极苔原、苔藓与巨石坡 | 草浪、岩缝滞水 |
| `Environments/RiverEstuary/` | 山溪、步桥、入海口与潮汐潟湖 | 桥墩绕流、涨潮顶托与混浊带 |
| `Environments/BlackSandReefs/` | 火山黑沙滩、尖锐礁群 | 回水湿线与破浪飞沫 |
| `Environments/Observatory/` | 北欧粗野主义海岸研究站、室内设备与通信桅杆 | 暖窗、冷天光、潮湿混凝土 |
| `Environments/DistantIslands/` | 远岛、峡湾与海平线 | 雨幕前后景与剪影层次 |
| `Experiments/<EffectName>/` | 任意跨区效果与试验关卡 | 自选机位和对照条件 |

正式共享资产只保留一个规范包。重导入按目标包和对象名更新原对象，若同名异类或需要自动追加数字则停止，报告冲突路径。移动和重命名通过编辑器处理引用与重定向器。

## 2　正式资产命名与 TASK-003 校验

大小写敏感，限 ASCII。主体由大写开头的英文词及可选的下划线分段组成，后续段可用数字、尺寸和编号，允许 `1mCube`。序号建议从 001 开始。表内正则可直接传入 Python `re.fullmatch`，贴图还必须执行表后完整表达式。先按资产类选择行，再匹配无扩展名的短名。不要预先剥除 Blender 的 .001、转换大小写或修剪空格。

| 类别 | 前缀或后缀 | 正则 | 合规短名 |
|---|---|---|---|
| Static Mesh | SM_ | `^SM_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | SM_Calib_1mCube |
| Skeletal Mesh | SK_ | `^SK_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | SK_Courier |
| Material | M_ | `^M_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | M_Landscape |
| Material Instance | MI_ | `^MI_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | MI_Basalt_001 |
| Material Function | MF_ | `^MF_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | MF_WorldState_Wetness |
| Material Parameter Collection | MPC_ | `^MPC_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | MPC_GlobalWorldState |
| Texture | T_ + _BC / _N / _ORM / _H / _M / _SDF | `texture.fullmatch(name)`，定义见下方 | T_Basalt_001_BC |
| Niagara System | NS_ | `^NS_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | NS_Rain_Splash |
| PCG Graph | PCG_ | `^PCG_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | PCG_BasaltScatter |
| Blueprint | BP_ | `^BP_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | BP_PlayerInteractionTracker |
| Level / World | L_ | `^L_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | L_Highland |
| VDB 导入的 Sparse Volume Texture | VDB_ | `^VDB_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | VDB_Funnel_001 |
| WeatherProfile DataAsset | DA_WeatherProfile_ | `^DA_WeatherProfile_[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*$` | DA_WeatherProfile_SeaMist |
| Control Rig | CR_ | `^CR_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | CR_Courier |
| Animation Blueprint | ABP_ | `^ABP_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$` | ABP_Courier |

贴图使用下列完整表达式，排除未知用途和重复用途。UDIM 仅对已声明的源图先剥离末尾的瓦片号（如 .1001）与文件扩展名，UE 资产不带瓦片号。Blender 导出对象名、Mesh 数据名、FBX 文件主名和 UE 短名须一致。辅助碰撞体单独校验，不作为资产导入。

```python
import re

texture = re.compile(r"^T_[A-Z][A-Za-z0-9]*(?:_(?!(?:BC|N|ORM|H|M|SDF)_)[A-Za-z0-9]+)*_(?:BC|N|ORM|H|M|SDF)$")
folder = re.compile(r"^[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*$")
collision = re.compile(r"^UCX_(SM_[A-Z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)*)_([0-9]{2})$")
assert texture.fullmatch("T_Rock_001_ORM")
assert not any(texture.fullmatch(x) for x in ("T_Rock", "T_Rock_RGB", "T_Rock_N_BC"))
```

正式目录按第 1 节根和一级目录分类，新增类别可登记扩展，下级逐段用 folder。碰撞体捕获组 1 必须等于目标 SM 全名，组 2 从 00 连续编号。拒绝 `SM_rock`、`SK__Hero`、`SM_Rock.001`、`T_岩石_N`。同包名大小写折叠后冲突也失败。报告至少包含对象、路径、字段、实测、期望及修复动作。

## 3　米制、轴向与枢轴

**源场景**使用 Metric、Unit Scale 1.0、Length Meters，1 Blender Unit = 1 m。右手 Z-up，建模正面指向 +X，右侧指向 −Y。**UE** 使用左手 +X 前、+Y 右、+Z 上，1 uu = 1 cm。源局部点 (x,y,z) 的目标为 (100x,−100y,100z) cm。交换链自动完成一次 100 倍换算。不得同时放大网格、场景单位和导入倍率。

1. 清理父级偏移、约束及负缩放，在发布副本上应用旋转与缩放，修复镜像后的绕序。先把目标枢轴放到世界原点再应用位置，最终 Location 和 Rotation 全零、Scale = (1,1,1)。逐分量误差 ≤ 1e-5，角度按弧度。检查世界矩阵，不能只查 UI 数值。角色在绑定前完成，禁止对已绑定骨架单独 Apply。
2. 道具、岩石、建筑使用局部包围盒底面中心 (0,0,0)，草木根部落地，角色 root 在足底投影。观测站及遗迹模块按 100 / 200 / 400 cm 网格设计，接缝面落在设计边界，旋转步长 90°。奇数米宽模块采用 50 cm 半格偏移对齐边线。相邻件实拼检查缝隙与穿插 ≤ 0.1 cm。
3. 导出时只选发布对象。所有路线 UE 导入平移、旋转均 0，缩放 1。若出现 −90° 漂移，检查导出轴和重复场景转换，禁止旋转关卡 Actor 或把补偿写进重导入参数。

| 路线 | Blender 发布设置 | UE 5.8 接收与验收 |
|---|---|---|
| FBX 静态网格，校准基线 | Selected Objects、Mesh，Scale 1，Apply Unit 开，Apply Scalings = FBX Units Scale（FBX_SCALE_UNITS），Forward = Y Forward，Up = Z Up，Use Space Transform 开，实验性 Apply Transform 关，Apply Modifiers、Triangulate Faces 开，Smoothing = Face，动画与 Add Leaf Bones 关 | 使用 FbxImportUI 传统导入器，当前会话 `Interchange.FeatureFlags.Import.FBX 0`。Convert Scene 和 Convert Scene Unit 开，Force Front XAxis 关，Transform Vertex to Absolute 开，Bake Pivot in Vertex 关。Y Forward 是 FBX 轴元数据设置，模型正面仍为 +X |
| glTF 2.0 / GLB 静态交换 | Selected Objects、+Y Up 开，米制，导出法线、UV、材质槽，禁用额外根旋转。文件坐标 (x,z,−y) | Interchange glTF 采用格式单位转换及 Y/Z 交换，单位倍率保留默认，用户缩放 1。不得再套 FBX 轴预设 |
| USD 静态交换 | Selected Only，Stage upAxis = Z，metersPerUnit = 1，维持右手系，不写额外根缩放或旋转 | USD Stage 按文件单位与上轴转换，禁止覆盖为 0.01 m 或额外偏航。烘成静态网格再测局部空间 |

骨骼 FBX 另开启 Armature 和所需动画，关闭 Add Leaf Bones，显式核对 root 与参考姿势。FBX Interchange、glTF、USD 或导出器换版时各自重跑下节，未通过的路线不得沿用基线结果。

### 3.1　一米校准体 SM_Calib_1mCube

**手工制作。** 在空场景设定上述单位。添加 Size 1 m 的 Cube，在编辑模式将全部顶点沿 Z 移动 +0.5 m，物体原点保持世界零点。检查局部 X/Y 为 ±0.5 m、Z 为 0 到 1 m。全选重算法线向外，展开 UV0，六面各占独立等大小方岛，留边且无重叠。主体赋 M_Calib_Body，+X 面赋红色 M_Calib_Front，+Z 面赋蓝色 M_Calib_Top。核对变换后按 FBX 基线导出。颜色只用于识别，自动检查使用槽名和法线。

**脚本复现。** 在仓库根目录运行 [create_calib_1m_cube.py](../../Tools/Blender/create_calib_1m_cube.py)。将 blender.exe 换为本机可执行文件路径。脚本用 bpy 创建同规格网格和 3×2 方岛，只导出选中网格，不保存 .blend。建议使用独立后台进程，交互运行会修改场景单位和选择。已有同名对象、材质或输出文件时停止。省略 `--` 及路径时输出到系统临时目录。

```powershell
$dir = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
& blender.exe --background --factory-startup --python-exit-code 1 --python Tools/Blender/create_calib_1m_cube.py -- (Join-Path $dir.FullName 'SM_Calib_1mCube.fbx')
```

**导入检查。** 用隔离工程导入 Static Mesh，关闭自动碰撞、材质与纹理生成、生成光照 UV 和 Nanite。保留槽名，必要时临时指定纯色材质。关闭 Bounds 扩张，在 Static Mesh Editor 或 Python 读取 LOD0 网格的局部坐标。按下列项目逐项记录。

- [ ] 资产名 SM_Calib_1mCube，8 个几何角点、12 个三角形、3 个材质槽。UV 和硬边可拆分渲染顶点，不能按渲染顶点数判错。
- [ ] 包围盒 Min = (−50,−50,0)，Max = (50,50,100) cm，尺寸 **100 × 100 × 100 cm**，每轴误差 ≤ 0.01 cm。1 cm 或 10000 cm 指向单位换算遗漏或重复。
- [ ] Front 两三角形均在 X = 50 cm，法线与 +X 点积 > 0.999。Top 两三角形均在 Z = 100 cm，法线与 +Z 点积 > 0.999。尺寸通过不能替代方向检查。
- [ ] 底面中心 `((Min.X+Max.X)/2, (Min.Y+Max.Y)/2, Min.Z)` 与局部枢轴 **(0,0,0)** 重合，误差 ≤ 0.01 cm。零变换放置应贴地，绕 Z 旋转不偏心。
- [ ] UV0 全部在单瓦片内，六岛无叠面。记录 DCC、引擎、导入器、包围盒与面法线。TASK-003 做重导入回归时另核对包名与对象数不变。

**TASK-002 实测记录。** Blender 4.3.2 Goo Engine → FBX → UE 5.8.2 独立命令行工程，FbxImportUI 按上表导入。LOD0 包围盒为 (−50,−50,0) 至 (50,50,100) cm，底心零偏移。三槽齐全，Front 与 Top 平面、法线及 UV0 范围检查通过。测试网格仅在内存启用 CPU Access 读取截面，不要求正式资产开启。此次为几何检查，未做渲染验收。

## 4　网格、拓扑、UV、Nanite 与碰撞

正式网格应无孤点、重复面、零面积三角形、非预期穿插、反法线和非流形连接。封闭实体每条边恰连两面。显式标识的薄片可有开边，必须验证背面材质与轮廓，禁止用双面材质掩盖破洞。导出前固定三角化与切线基准，法线贴图烘焙和 UE 重建切线统一使用 MikkTSpace。检查实际导入的材质槽次序与顶点色。

| 类型 | 几何与渲染要求 | 碰撞与验收 |
|---|---|---|
| 荒野、岩石、山体 | 静态自然体启用 Nanite，优先封闭，切面须封底或明确隐藏边界。检查远景轮廓、近景裂面、距离场与 Lumen 表现 | 行走面和大型阻挡物使用简化凸包，碎石无交互则 NoCollision。检查回退网格与可见轮廓 |
| 观测站、步桥与硬表面遗迹 | 按网格拆模块，保留倒角和受光面，硬边配 UV 缝。密集静态件启用 Nanite，薄板与镂空检查远距消失 | 门洞分别制作两侧和顶部 UCX，通道中间留空。以角色胶囊测试台阶、门洞、转角与连续地面 |
| 植被 | Nanite Foliage 优先实几何叶簇，限制遮罩过绘。WPO 指定最大位移与距离淡出，检查强风下裁切、VSM 失效成本和远景密度 | 树干简化胶囊或凸包，细枝叶关闭阻挡。风动不得移动树根或放大物理碰撞 |
| 角色 | 肩、肘、膝、眼口用连续四边形变形环，极点避开弯折。骨骼局部 +Y 从头到尾，左右关节采用一致的弯曲轴与镜像 Roll 规则，单 root、无负缩放、无冗余叶骨。参考姿势面朝 +X | 用 Physics Asset 胶囊与凸包。检查深蹲、举臂、转头、根运动 1 m = 100 cm，杜绝翻骨、拉裂与脚滑 |

**风顶点色**为线性 0…1，导入时保留或 Replace，拒绝默认全白。R = Main Sway 主摆幅，根部 0，梢部 1。G = Branch Flutter 枝叶颤动，主干 0。B = Phase Randomization，同一叶簇共享稳定相位。A = Stiffness，硬根 1，柔软叶尖 0。按 `R × (1−A)` 控制总体位移，B 不得逐帧随机。顶点色不可与 AO 共用。

**UV0** 是主 PBR 坐标。非重复资产归一到 [0,1]，无意外重叠、翻转或越界。UDIM、Trim、平铺及镜像必须在资产说明中列出用途、范围和切线处理。英雄资产 **10.24 px/cm**，中景环境 **5.12 px/cm**，允许 ±10%。用 `sqrt(UV三角形面积总和 × 纹理宽 × 纹理高 / 对应网格面积cm²)` 测量有效密度，平铺计入材质 UV 缩放。1 m 英雄面应覆盖 1024 px，中景 512 px。2K 图集岛间距至少 8 px，按分辨率同比缩放，检查 mip 漏色。校准体只验 UV 布局。

**UV1** 为 Lightmap / Mask 预留。正式场景静态件提供独立单瓦片、非重叠展开，目标遮罩分辨率下间隔 ≥ 4 texel。关闭静态光照的当前管线不自动覆盖手绘 UV1。角色、程序生成薄片和校准体无第二通道用途时允许留空。

### 4.1　茂密北方林的风与季相

按上层针叶冠、中层落叶木与幼树、下层灌丛和林地草苔布置，保留林窗、溪岸和林缘。三层共享世界风向，林下按上层遮蔽衰减，山口和林缘按暴露度加阵风。用同一机位看晴日斑驳光与飑线压弯后的剪影。

- 可沿用上述 RGBA，或用 Pivot Painter 保存树干 → 主枝 → 叶簇父子枢轴。先弯干，再随父变换旋枝，最后高频扰叶。用 `Forest_CanopyWindTurbulence` 缩放颤动，按实例错相，树根锁定。两种驱动避免重复叠加主摆。
- 另用线性 `_M`，R 为枝顶承雪能力，G 为秋色敏感度，B 为可脱落比例。承雪量取 R × 朝上权重 × `Forest_CanopySnowLoad`，增加下垂并减弱细颤。G × `Forest_AutumnHueShift` 只作用于易变色叶，B × `Forest_LeafDropRate` 驱动稳定种子的落叶筛选和粒子，常绿针叶可置 G、B 为零。
- 同看近枝、远冠和 VSM 成本，按距离淡出细颤，保留低频主摆。核查最强阵风叠满载雪时的包围盒与根部稳定性。

### 4.2　观测站内外照明

沿工作台、仪表和入口放置可解释的暖色实灯（建议 2700–3200 K 起调）。发光材质表现灯罩与设备屏幕，局部 Rect / Point Light 负责可控照度，核对 Lumen 间接光避免重复增亮。用窗框、檐口和墙厚限制漏光，桅杆信号灯独立控制。

室外混凝土、玻璃和湿礁共享冷色天空、云影及雾消光。按契约用 `Observatory_WarmLightGain` 调局部暖光，门窗过渡遮罩混合角色补光，保持室外白平衡。固定曝光比较 WP_02、03、05、08 的外景、窗边和室内反打，检查风暴中无硬日影、暖窗有层次、夜间面部和桅杆可辨。

## 5　PBR、纹理打包与神经细化验收

### 5.1　Windows 桌面纹理

| 后缀 | 数据 | UE Compression Settings 与目标格式 | sRGB |
|---|---|---|---|
| _BC | 去光照 Base Color | 英雄 BC7，普通无 Alpha 用 Default / DXT1 (BC1)，不存 AO 和高光 | True |
| _N | 切线空间 DirectX Y-down | Normalmap / BC5，XY 编码，Z 重建。OpenGL 源只翻转一次绿色通道 | False |
| _ORM | R = AO，G = Roughness，B = Metallic | Masks，或 Default 且手动关闭 sRGB。无 Alpha 时目标 BC1，检查低粗糙度色阶 | False |
| _H | 单通道高度 | Displacementmap，源保留 16 位。需要精密高度时检查构建结果为 G16 并记录零位与 cm 振幅 | False |
| _M | 独立遮罩 | 单通道 Grayscale / G8，多通道 Masks，记录每通道用途 | False |
| _SDF | 单通道有符号距离 | Grayscale / G8，0.5 为边界，内部大于 0.5，记录距离宽度 | False |

同组 BC、N、ORM 共用 UV、裁切、朝向与 tile 周期。缺 AO 填 1，裸露金属 Metallic 取 1，泥、植被、积雪与氧化层取 0，按实际粗糙度填 G。禁用重复伽马转换。导入后检查目标平台纹理格式、通道和 mip，不能只看源图扩展名。

### 5.2　《死亡搁浅》式高地的反照率标定

参考 [Epic PBR 实测基准](https://dev.epicgames.com/documentation/en-us/unreal-engine/physically-based-materials-in-unreal-engine) 的炭黑、土壤、草、新雪和铁，给出本项目线性亮度 Y 的**调色起始区间**。按线性 sRGB / Rec.709 工作空间计算 `Y = dot(BaseColor, float3(0.2126,0.7152,0.0722))`。在指定天气响应后、光照和色调映射前取代表区域中位数，排除水洼、裂缝、边缘与混材。湿态目标仅校验一次，不得把动态变暗预烘到干态 BC。

| 材质样区 | 线性 Y | 验收观察 |
|---|---|---|
| 湿黑玄武岩 | 0.020–0.055 | 背光下气孔仍可分，水膜高光由法线与粗糙度产生 |
| 高地苔藓 | 0.075–0.190 | 黄绿与暗绿可分，避免饱和绿污染间接光 |
| 湿泥 | 0.035–0.090 | 泥粒暗于草，积水反射与土色分离 |
| 积雪 | 0.60–0.85 | 新雪靠近 0.81，日照下坡向层次仍可辨 |
| 锈钢 | 氧化层 0.075–0.220，裸铁 0.50–0.62 | 锈层按非金属检查，裸铁另查反射色和 Metallic 分区 |

中性 LookDev 放置 18% 灰球、镜面球和白卡，锁定 EV、白平衡、局部曝光参数、灯光与相机。先看 Base Color / Roughness / World Normal 缓冲，再看 Lumen 间接光和最终画面。超范围样区须复核来源与风化程度，禁止用自动曝光掩盖压黑或过曝。

### 5.3　DLSS 5 Texture Refinement QA Checklist

本项目将以下检查用于神经细化前后对照。记录实际可用插件、模型、驱动、输入输出分辨率及开关。未接入时标记“未测”，保存原生基准。下列项目均须保留同机位 A/B 图，不能以超分结果替代源纹理验收。

- [ ] **Delighting**　旋转主光 180°，检查 _BC 无固定方向阴影、镜面亮斑、AO 乘黑或残留环境色。
- [ ] **Seamless tiling**　用 4×4 平铺检查四边、四角与斜视 mip，跨瓦片无接缝、重复亮斑或高度断层。
- [ ] **Normal ↔ Roughness**　掠射光下法线细节与 ORM.G 的湿润变化对位，划痕无反凸、高光漂移、过锐闪烁或颗粒爬动。
- [ ] **Neutral LookDev**　同一曝光完成晴天和降雨、静帧与慢速横移。核对灰球、反照率、物体边沿、细叶、肤色与 NPR 线条，神经细化不得改写材质身份或产生拖影。失败即退回源图或材质修正，重跑整组。

## 6　硬件与运行预算

基准机 R9 9950、RTX 5080 16 GB VRAM、48 GB RAM。目标 2560 × 1440 输出、DLSS Quality、关闭帧生成与垂直同步，持续 **≥ 60 FPS**。以下均为分配目标。未安装或无法使用 DLSS 时单列原生对照，不能标记 DLSS 达标。

| GPU 项 | 每帧上限 ms | 超支时优先检查 |
|---|---:|---|
| 深度、Nanite、Base Pass | 3.00 | 叶片过绘、材质槽、可见实例 |
| 直接光与 VSM 之外的照明 | 1.20 | 重叠动态光源 |
| Lumen GI + Reflections | 3.50 | 追踪距离、反射粗糙度、场景更新 |
| VSM | 2.00 | 风动 WPO、缓存失效、局部光 |
| Volumetric Cloud | 1.20 | 步数、阴影采样、远景更新 |
| Heterogeneous Volume / VDB | 1.00 | 稀疏体素范围、步长、动画驻留帧 |
| 雾、水、透明与 Niagara | 1.50 | 屏幕覆盖率、粒子数与折射 |
| 后处理、DLSS、UI | 1.80 | 分辨率链、额外全屏 Pass |
| **合计** | **15.20** | **相对 16.67 ms 保留约 1.47 ms** |

- **内存。** 进程专用显存峰值 ≤ 10 GB（按十进制字节核对）。Texture Streaming Pool 初始 `r.Streaming.PoolSize 4096`，以引擎 MB 计。其余空间留给 Nanite、VSM、Lumen、渲染目标、VDB 与非流送资源。以实际驻留为准，不把子池重复相加。要求预热后无 Pool Over Budget、无持续 mip 降级。系统物理内存建议留 ≥ 8 GB 余量。
- **采样。** 独立 Development 包，固定画质、相机路线与时间步设置，WP_01 至 WP_08 各预热 30 s，再各录 3 次 60 s。用 `stat unit`、`stat gpu`、`stat streaming`、`stat RHI`、ProfileGPU 和 Unreal Insights 记录 P50/P95、峰值专用显存及掉帧位置。每轮平均 ≥ 60 FPS 且 P95 帧时 ≤ 16.67 ms，Game / Render 线程各以 P95 ≤ 12 ms 为目标。GPU 分组按不重复的事件统计，异步重叠以实际帧关键路径为准。
- **离线隔离。** AI 批量生成、超分、训练及 VDB 离线转换与实时验收分时运行。测试前结束批任务并确认显存释放，预热着色器和流送，排除编辑器与其他渲染进程争用。单独记录离线吞吐和峰值，不混入实时性能报告。

## 7　正式交付回归

1. **导入基准**按 3.1 的尺寸、方向、枢轴三项记录，附导出与导入器版本。
2. **参数完整性**按 [集合契约](MPC_GlobalWorldState_Contract.md) 与 [机器表](mpc_global_world_state.json) 核对名称、类型、单位、上下界、默认、写入者和读取者。自定义天气按 [WeatherProfile Schema](weather_profile.schema.json) 校验后再测试混合。
3. **晴雨对照**用 WP_02 → WP_03 看六类对象，WP_04 / 05 / 07 做极端回归，WP_01 / 06 / 08 覆盖雾、潮与夜景。将参数验算和场景实测分别记录。
