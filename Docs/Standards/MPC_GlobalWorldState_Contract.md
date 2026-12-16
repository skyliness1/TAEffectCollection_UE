# MPC_GlobalWorldState · 全局环境参数契约

**DS_AITA_Lab　|　UE 5.8　|　v2.0.0　|　TASK-002**

包名 `/Game/DS_AITA/Materials/MPC_GlobalWorldState`。与 [机器表](mpc_global_world_state.json) 和 [WeatherProfile Schema](weather_profile.schema.json) 同版使用。六层共 **83 项，71 Scalar + 12 Vector**。保留 v1 的 36 个名称、类型及相对顺序。下文定义待接入的运行时行为与验收数据，场景实测另记。

## 从天气描述到一帧世界状态

采用**连续、可组合的程序化气象引擎**。天气由不断变化的场、时间曲线和分区遮罩形成。WeatherProfile JSON 与 UE `DA_WeatherProfile_*` DataAsset 表达相同数据，可独立创作、分层、混合、局部覆盖。下列八个起点没有枚举或数量限制。按数据发现新资产，禁止按示例 ID 写天气分支。

| 层 | 作者控制 | 共享输出与边界 |
|---|---|---|
| 1　云与天空 | 低中高层云底、厚度、覆盖、漂移和切变，光学密度、砧顶和云隙光 | 分层采样同一世界空间噪声和投影，输出总云量、太阳方向与增益 |
| 2　大气与单体 | 散射、山谷辐射雾、平流海雾、雨幕、飑线、闪电、特殊天象 | 雾、能见度、天光和阴影共用风暴强度。极光可独立出现 |
| 3　海陆响应 | 风海、残余涌浪、潮位、径流、地表历史、雪线 | 同步外海位移、白沫、河口湍流、黑沙湿线和积雪 |
| 4　四季与森林 | 周期季节、物种曲线、秋色、落叶、枝雪 | 分层风响应和归一化季节权重 |
| 5　交互与风格 | 玩家、写实和 NPR/PBR 角色、观测站 | 共用环境光，在脸、衣发、室内外分别设遮罩 |
| 6　开放实验 | 四个标量、两个向量 | 可租用的零初始值通道，语义由实验声明 |

**最小局部层示例**　把以下配置以 0.6 权重叠到任意起点，雾带沿峡湾进入。没有列出的字段保持原值，扩展数据可由专用模拟器消费。

```json
{
  "id": "FjordMistRibbon",
  "metadata": {"author": "TA", "seed": 42},
  "tags": ["coast", "local"],
  "cloud_genera": [{"name": "Orographic Mountain Cap", "description": "山脊迎风侧"}],
  "mpc_overrides": {"SeaFog_AdvectionBank": 0.72, "Custom_EnvScalar_01": 0.35},
  "custom_extensions": {"FjordMist": {"slot": "Custom_EnvScalar_01", "unit": "curl", "bandWidth_m": 80}}
}
```

### 合成、解析与写入

1. **输入**　逐份按 Schema 校验，`id` 唯一。选择 `mpc_overrides`（任意子集或全集）或 `values`（完整解析快照）之一。机器表沿用 `presets[id].values`，单个 `presets[id]` 可直接作为 Profile。数据资产保留同名字段、类型、元数据和未知扩展。未知核心键报错，新增现象用 `custom_extensions` 命名空间。v1 的 A/B/C/D 可分别以 WP_02/03/05/07 为迁移起点，数值重新求解。
2. **分层**　以 WP_02 的集合默认值初始化。按背景曲线 → Profile 层 → 局部天气体积 → Sequencer / TA 覆盖顺序，层内按优先级从低到高、同级按 ID 字典序依次处理。只对提供的独立输入做 `lerp(current,target,saturate(weight × spatialMask))`。权重为零时原样透传。时刻和季节走 24 h 与 4 季最短弧，恰半周期走正向。风和太阳 RGB 用单位球插值，对向取固定正交轴，静风保留最近有效方向。以同一太阳轨道采样时刻、方向和曙暮光 NightFactor，禁止停留在夜间正日照。
3. **空间**　相对平均海平面以 m 计算云层，世界点与水位偏移用 cm。主单体位置向量 A 为半径，局部核取 `1-smoothstep(0.6,1,distance/radius)`，半径为零时核为零。旋转或上升强度先乘核再参与局地解析。参考表给出作用区内的有效量，勿重复衰减。每 World 的 MPC 只有一份，存主采样点结果与主单体几何。并存单体用体积列表、场纹理或实例数据在各点重算，同一位置的云、海面、灯光与岸线用同一核。远景风暴下的海域也要按当地场求解，不能只用相机处的平静值。
4. **解析**　所有层合成后逐帧执行下节公式。仅混合驱动量与历史状态，派生字段和向量的派生分量总是重算。输入中显式提供的派生值只作校验断言，失配报错。完整快照先独立复算，再参与混合。发布前把结果作为完整 `values` 再过 Schema 和语义断言，失败保留上一有效帧并报告字段、位置和来源。禁止覆盖层绕过最终解析直接写物理结果。
5. **单写者**　每 World 一个 BP_WorldStateManager，在 BeginPlay 初始化，按游戏时间推进，用带 World Context 的 Set Scalar / Vector Parameter Value 提交变化项。BP_PlayerInteractionTracker 在移动后独占两个玩家向量，切天气跳过。扩展槽按下文独占。只读桥在各方完成后统一 Get Scalar / Vector，向 Niagara `User.*`、灯光、雾、浮体转发同帧值。连续写入没有事务保证，依 Tick 顺序同步。渲染材质直接读集合，组件和粒子禁止回写。
6. **资产更新**　按 JSON 的 `asset_path` 和 `parameters` 分流至 `scalar_parameters`、`vector_parameters`，写 `parameter_name`、`default_value`。向量用 `unreal.LinearColor(*default)` 保留原值。按名保留 GUID 与相对顺序，新增项追加。大小写、重复、类型、缺项和额外项报差异，禁止自动删除引用项。拒绝非有限数、缺通道及越界，向量逐分量按含端点范围检查，位置、速度和方向保持线性。JSON 双精度复算容差 1e−5，UE 浮点回读按 1e−5 或单精度末位舍入误差较大者。

### 云、局地现象与时间

- **形态开放**　`cloud_genera` 用自由名称或带说明对象。Stratus / Stratocumulus 可铺低层，Cumulus / Altocumulus 用分离胞体，Cirrus 拉伸高层。Cumulonimbus / Anvil 从云底贯穿至高层，Shelf Cloud 沿阵风锋展开，Orographic Mountain Cap 乘地形迎风遮罩。分层速度 XYZ 按秒积分，层内高度归一值 h 从 0 到 1，局部速度取 `XYZ × (1 + A × (2h−1))`。阴影与云体共用位移。更多层可在扩展中存独立噪声、速度与高度，按低中高段投影合成。
- **雾与降水**　谷底雾按 `ValleyFog_Density × exp(−ValleyFog_HeightFalloff × max(0,离谷底米数))` 衰减，平流海雾沿海风移动。远景 Virga 仅调雨幕强度，落地才写 RainIntensity。闪电位置 A 同步 LightningFlash，预览可锁峰值，运行时 0.2 s 内衰减至零。通用单体可表现旋涡、上升柱、雪飑或自定义异常，扩展描述旋向和结构。特殊天象显示量独立于风暴能量，极光无需起浪。
- **季节**　令 `t = Season_Continuous % 4`、`i = floor(t)`、`f = t−i`。按春夏秋冬顺序，仅第 i 项为 1−f，下一项模 4 为 f，其余清零。总和为 1。森林秋色、落叶和枝雪按物种曲线或作者输入连续变化，常绿与落叶种共享季节时钟。风与遮罩接法见 [工程规范 §4.1](UE58_Blender_Engineering_Standard.md)。

## 气象、海况与光照的确定性联动

以下是项目的实时视觉近似。外海充分发展风浪的波高锚点参考 [Met Office 蒲福风级表](https://weather.metoffice.gov.uk/guides/coast-and-sea/beaufort-scale)，0 级取 0，12 级以 14 m 作项目锚点。连续风级、阵风下限和着色响应均为项目曲线，不用于航海预报。风浪立即满足风暴下限，长周期涌浪可独立滞后和消退。

令 `sat` 限幅到 [0,1]，W 为 WindStrength_Norm，R 为 RainIntensity，Z 为 SnowIntensity，U 为 WeatherCell_SwirlOrUpdraft。R+Z ≤ 1。各行按顺序计算，使用未取整的 B。风向 A = W，太阳 RGB 为指向太阳的单位向量，SunElevation_Norm = 其 Z。

```text
S = max(Storm_SquallIntensity, U, AnomalyStormIntensity, FunnelCloudProximity, 0.8 × Cloud_AnvilDevelopment)
B = Ocean_BeaufortScale = max(12W, 10S, 8R, 8Z)
X = max(S, R, Z, sat((B−6)/3))
Cloud_LowCoverage = max(输入低云量, X)
C = CloudCoverage = 1 − (1−Cloud_LowCoverage)(1−Cloud_MidCoverage)(1−Cloud_HighCoverage)

H[0..12] = [0, 0.1, 0.2, 0.6, 1, 2, 3, 4, 5.5, 7, 9, 11.5, 14]  (m)
H(B) = 在相邻风级间线性插值，B=12 时直接取末项
Ocean_WaveAmplitude = sqrt((50 × H(B))² + Ocean_SwellAmplitude_cm²)
Ocean_WaveChoppiness = sat(B/10 + 0.10U)
Ocean_WhitecapFoam = sat((B−2)/9 + 0.12R + 0.08U)
Estuary_FlowTurbulence = sat(0.65B/12 + 0.20R + 0.12 × RiverFlowSpeedScale
                             + 0.16 × sat(Estuary_TideLevel_cm/300) + 0.15U)
Forest_CanopyWindTurbulence = sat(0.8B/12 + 0.25S + 0.08 × WindGustFrequency)

D = Cloud_OpticalDensity, F = FogDensityScale, M = SeaFog_AdvectionBank, V = ValleyFog_Density
A = AmbientSkyLightAttenuation = max(0.85X, min(0.95, 0.65CD + 0.15F/4 + 0.10M + 0.12R + 0.08Z))
Visibility_Distance_m = max(50, 30000 / (1 + 2F + 20V + 14M + 18R + 40Z + 45X²))
SunDirection_Color.a = SunElevation_Norm > 0 ? (1−NightFactor)(1−A)(1−sat(X/0.8)) : 0
Shadow_SunHardness = SunDirection_Color.a × (1−CD)
RainStreakSpeed = 250R
```

- **水体**　波高乘 50 转为半波高 cm，和涌浪按能量合成，避免再次加涌浪。旧 OceanWaveAmplitude、OceanFoamIntensity 分别镜像 Ocean_WaveAmplitude、Ocean_WhitecapFoam。海面材质、浮体与 Niagara 共用相位，浪尖白沫叠加近礁破碎带。河口受潮位与径流共同影响，涨潮方向由潮位时间导数或扩展提供。山湖按风区长度与山体遮蔽缩放短浪，冻膜和浮冰受 FrostIntensity 驱动，禁止直接套外海振幅。
- **光与影**　天空光乘 1−A，薄雾和海面反射采同一环境。直射日光乘太阳 A，硬影权重和云隙光分别取 Shadow_SunHardness 与 Cloud_SunBreakIntensity × 太阳 A × 局部云隙遮罩。X ≥ 0.8 时两者归零，保留冷色漫射、瞬时闪电和局部暖灯。观测站用 Observatory_WarmLightGain 调实灯与窗边补光，按门窗距离淡出，不抬高全局天光。
- **地表记忆**　快照以 GlobalWetness、PuddleFillLevel、SnowCoverage 初始化历史。实时每步 Δt 秒，裸露面湿度取 `max(R, sat(旧湿度 + Δt × (0.1R − 0.005(1−R)(1−A))))`。积水取 `sat(旧积水 + Δt × (0.04R − 0.003(1−R)))`，积雪取 `sat(旧积雪 + Δt × (0.02Z − 0.002(1−FrostIntensity)))`。快照也须满足湿度 ≥ R。黑沙潮线另取湿度与冲刷遮罩的最大值，室内乘遮雨遮罩。季节雪线使用 Permafrost_SnowLine_Z 加 SnowHeightBias_Z，永久冰雪取地形底值与季节雪的最大值。
- **验收下限**　S ≥ 0.8 或 W ≥ 0.8 时 B ≥ 8、振幅 ≥ 275 cm、白沫 ≥ 0.66、湍流 ≥ 0.43、天光衰减 ≥ 0.68，且无直射硬影。单体强度非零须有正半径。Schema 检查已给出的阈值组合与类型范围，任意稀疏层可省略派生项。跨字段算术、单位方向、季节归一和混合后约束由解析器逐帧复算。

### 扩展槽与玩家交互

1. 在 `Experiments/<EffectName>/` 申请空闲槽，按 World 登记所有者、单位、范围与复位值。四个 Custom_EnvScalar 和两个 Custom_EnvVector 均预声明，默认全零。激活的 TA 实验、Sequencer 或 BP override 三选一写同一槽，冲突时改用空槽或私有参数。
2. 例如由 Sequencer 把 Custom_EnvScalar_01 从 0 推至 0.35，实验材质的 Collection Parameter 同名读取，Niagara 通过桥接读取。向量可传局部中心 XYZ 与半径 A。退出、卸载或交还时写零并释放。快照中的零值不覆盖其他持有者。
3. v2 集合及消费节点接入后，更新槽值**无需改变核心 MPC 布局或重编译已有材质**。首次接线、新 Shader 和 v1 升级到 v2 的布局变动另计。超出六槽可用私有实例、Niagara User 参数或场纹理。
4. 玩家足底与速度按当前世界原点以 cm 和 cm/s 记录。重定位时重采样，瞬移清速度，无有效玩家时两向量清零。位置越界停用并记录，速度超限等比限长，A 为 RGB 模长，容差 0.01 cm/s。大世界同原点相减后再转 float。多人共享一个主源，其他走实例。联测用 [100,200,0,150] 和 [300,400,0,500] 检查 150 cm 内草、水、雪互动。

## 八个可组合参考起点 · Reference Starting Profiles

每行对应一份完整快照。表内数值为显示舍入，精确回放读 JSON。所有示例禁用玩家交互并释放实验槽，使用者可替换任意输入、叠层或新增 ID。

| ID | 画面与检查重点 | Bft | 振幅 cm | 白沫 | 河口湍流 | 天光衰减 | 视距 m | 湿度 |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `WP_01_DawnValleyFog_Cirrus` | 清晨谷底辐射雾、高空卷云，微风平海与镜面山湖 | 0.60 | 3.16 | 0.00 | 0.18 | 0.05 | 1448 | 0.32 |
| `WP_02_SummerClear_FairCumulus` | 盛夏晴天积云和高积云，森林斑驳日照与温暖站外景 | 2.40 | 20.59 | 0.04 | 0.25 | 0.06 | 23077 | 0.05 |
| `WP_03_NordicStratocumulus_RainCurtain` | 《死亡搁浅》参考基准，层积云、远景 Virga 雨幕、海岸破云光与观测站暖窗 | 5.16 | 119.01 | 0.38 | 0.54 | 0.45 | 1699 | 0.76 |
| `WP_04_SevereSquall_Cumulonimbus` | 强对流积雨云飑线，暗海狂浪、林木与苔原草压弯、全湿黑沙 | 8.00 | 286.40 | 0.83 | 1.00 | 0.88 | 382 | 1.00 |
| `WP_05_CoastalSupercell_Waterspout` | 海岸超级单体与水龙卷，高浪碎沫、低能见度水雾、冷色漫射无硬日影 | 10.44 | 531.27 | 1.00 | 1.00 | 0.95 | 357 | 1.00 |
| `WP_06_AutumnGale_WetEstuary` | 深秋红黄落叶，大风涨潮，桥下径流与海水交汇成浑浊浪花 | 8.16 | 311.08 | 0.76 | 1.00 | 0.68 | 623 | 0.93 |
| `WP_07_WinterBlizzard_LowSnowline` | 严冬暴雪压低雪线，枝头重雪、湖面霜与浮冰、漫天风雪 | 9.24 | 388.46 | 0.80 | 0.53 | 0.85 | 287 | 0.15 |
| `WP_08_ClearColdNight_AuroraLookDev` | 清冷晴夜，可选弱极光，观测站与跨风格角色补光对照 | 1.56 | 16.03 | 0.00 | 0.15 | 0.02 | 13636 | 0.12 |

### 固定镜头验收

锁曝光、白平衡与机位，先做 WP_02 → WP_03 晴雨对照，再混入 WP_04 / 05，最后以 WP_07 / 08 检查昼夜和积雪。用 WP_01 与 WP_06 分别补测谷底与桥墩。每段都抽查过渡帧。

| 对象 | WP_02 / 03 | WP_04 / 05 | WP_07 / 08 |
|---|---|---|---|
| 地形 | 同一洼地由干到湿，坡面不积镜面水 | 黑沙全湿、雨滴打散反射 | 低雪线与永久冰盖衔接，陡坡露岩 |
| 玄武岩与建筑 | 岩孔和混凝土背阴可辨，暖窗映入水面 | 窗面水痕、闪电前后帧与冷海一致 | 霜边可见，室内灯不过曝 |
| 植被 | 林隙光转柔，湿叶高光收窄 | 干枝叶依次响应，苔原草压低，根部稳定 | 承雪下垂，风停后仍有枝雪 |
| 水体 | 近海起沫，远景雨幕落点可分 | 高浪、碎沫与飞沫同步，浪峰和浮体同相 | 湖面结霜，暴雪外海仍起浪 |
| 写实角色 | 干衣至湿发，保留皮肤微法线 | 饱水织物与短闪下五官可读 | 肩雪、睫毛霜和暖补光分离 |
| NPR + PBR 角色 | 面部湿润系数从 0.12 到 0.22 | 轮廓光受抑，冷灰阴影无线条抖动 | 眼部不积雪，脸线与夜间轮廓稳定 |

## 参数字典

范围与默认值均为线性数据。按层查询，每层内沿用机器表顺序。向量通道依次为 RGBA。

### Layer 1 · Cloud & Sky（20）

| Name | Type | Category | Unit | Range | Default | Writer | Readers | Description |
|---|---|---|---|---|---|---|---|---|
| TimeOfDay_Hours | Scalar | Cloud & Sky | h | 0 .. 24 | 12 | BP_WorldStateManager | 天空、日照曲线 | 当地太阳时，24 回卷为 0 |
| SunElevation_Norm | Scalar | Cloud & Sky | sin(仰角) | -1 .. 1 | 0.8 | BP_WorldStateManager | 天空、地表、角色 | 指向太阳的单位向量 Z，负值在地平线下 |
| NightFactor | Scalar | Cloud & Sky | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 天空、夜灯、角色 | 夜间混合量，受曙暮光曲线控制 |
| CloudCoverage | Scalar | Cloud & Sky | 覆盖率 | 0 .. 1 | 0.201 | BP_WorldStateManager | 云层、天空、角色 | 三层云量的合成覆盖率 |
| SunDirection_Color | Vector | Cloud & Sky | 单位向量,倍率 | [-1,-1,-1,0] .. [1,1,1,4] | [0.6,0,0.8,0.9355825] | BP_WorldStateManager | 天空、水面、角色 | RGB 世界空间表面指向太阳，A 为无色日光增益 |
| Cloud_LowCoverage | Scalar | Cloud & Sky | 权重 | 0 .. 1 | 0.15 | BP_WorldStateManager | 体积云、云影 | 低层云的投影覆盖率 |
| Cloud_LowBase_m | Scalar | Cloud & Sky | m | -500 .. 25000 | 1450 | BP_WorldStateManager | 体积云、山顶雾 | 低层云底相对平均海平面的高度 |
| Cloud_LowThickness_m | Scalar | Cloud & Sky | m | 1 .. 20000 | 950 | BP_WorldStateManager | 体积云、云影 | 低层垂直厚度，启用时大于零 |
| Cloud_LowDrift_mps | Vector | Cloud & Sky | m/s,权重 | [-150,-150,-50,0] .. [150,150,50,1] | [4,1,0,0.05] | BP_WorldStateManager | 云噪声、云影 | 低层世界 XYZ 平流速度，A 为层内切变权重 |
| Cloud_MidCoverage | Scalar | Cloud & Sky | 权重 | 0 .. 1 | 0.06 | BP_WorldStateManager | 体积云、云影 | 中层云的投影覆盖率 |
| Cloud_MidBase_m | Scalar | Cloud & Sky | m | -500 .. 25000 | 4400 | BP_WorldStateManager | 体积云、山顶雾 | 中层云底相对平均海平面的高度 |
| Cloud_MidThickness_m | Scalar | Cloud & Sky | m | 1 .. 20000 | 450 | BP_WorldStateManager | 体积云、云影 | 中层垂直厚度，启用时大于零 |
| Cloud_MidDrift_mps | Vector | Cloud & Sky | m/s,权重 | [-150,-150,-50,0] .. [150,150,50,1] | [9,2,0,0.2] | BP_WorldStateManager | 云噪声、云影 | 中层世界 XYZ 平流速度，A 为层内切变权重 |
| Cloud_HighCoverage | Scalar | Cloud & Sky | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 体积云、云影 | 高层云的投影覆盖率 |
| Cloud_HighBase_m | Scalar | Cloud & Sky | m | -500 .. 25000 | 9000 | BP_WorldStateManager | 体积云、山顶雾 | 高层云底相对平均海平面的高度 |
| Cloud_HighThickness_m | Scalar | Cloud & Sky | m | 1 .. 20000 | 250 | BP_WorldStateManager | 体积云、云影 | 高层垂直厚度，启用时大于零 |
| Cloud_HighDrift_mps | Vector | Cloud & Sky | m/s,权重 | [-150,-150,-50,0] .. [150,150,50,1] | [22,5,0,0.25] | BP_WorldStateManager | 云噪声、云影 | 高层世界 XYZ 平流速度，A 为层内切变权重 |
| Cloud_AnvilDevelopment | Scalar | Cloud & Sky | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 体积云、风暴 | 垂直塔体向砧状云顶展开程度 |
| Cloud_OpticalDensity | Scalar | Cloud & Sky | 权重 | 0 .. 1 | 0.45 | BP_WorldStateManager | 体积云、天光 | 云内消光与暗部深度 |
| Cloud_SunBreakIntensity | Scalar | Cloud & Sky | 权重 | 0 .. 1 | 0.3 | BP_WorldStateManager | 体积光、天空 | 云隙体积光请求量，最终乘日光与风暴遮罩 |

### Layer 2 · Atmosphere & Cells（22）

| Name | Type | Category | Unit | Range | Default | Writer | Readers | Description |
|---|---|---|---|---|---|---|---|---|
| AnomalyStormIntensity | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 异常云、VDB、Niagara | 异常风暴能量，普通暴雪不必拉满 |
| FunnelCloudProximity | Scalar | Atmosphere & Cells | 接近度 | 0 .. 1 | 0 | BP_WorldStateManager | 漏斗云、海面、Niagara | 主观察点距离衰减，1 表示处于核心 |
| RainIntensity | Scalar | Atmosphere & Cells | 强度 | 0 .. 1 | 0 | BP_WorldStateManager | 雨幕、水面、角色 | 到达地面的液态降水，参与风浪和湿润计算 |
| SnowIntensity | Scalar | Atmosphere & Cells | 强度 | 0 .. 1 | 0 | BP_WorldStateManager | 雪幕、Niagara、天空 | 固态降水瞬时量 |
| FogDensityScale | Scalar | Atmosphere & Cells | 倍率 | 0 .. 4 | 0.15 | BP_WorldStateManager | 雾组件、远景、VDB | 相对关卡基础消光密度 |
| LightningFlash | Scalar | Atmosphere & Cells | 脉冲 | 0 .. 1 | 0 | BP_WorldStateManager | 天空、闪电、角色 | 闪电位置向量 A 的同步镜像 |
| WindStrength_Norm | Scalar | Atmosphere & Cells | 强度 | 0 .. 1 | 0.2 | BP_WorldStateManager | 植被、布料、Niagara | 背景风强，复制到风向 A，局地阵风另算 |
| WindGustFrequency | Scalar | Atmosphere & Cells | Hz | 0 .. 5 | 0.25 | BP_WorldStateManager | 植被、海面、Niagara | 每秒阵风周期，0 为稳定风 |
| WindDirection_Strength | Vector | Atmosphere & Cells | 单位向量,强度 | [-1,-1,-1,0] .. [1,1,1,1] | [1,0,0,0.2] | BP_WorldStateManager | 植被、海面、布料、Niagara | RGB 世界风吹向，A 为归一化风强 |
| Atmosphere_ScatteringScale | Scalar | Atmosphere & Cells | 倍率 | 0 .. 4 | 1 | BP_WorldStateManager | 天空、远景 | 背景散射相对倍率 |
| ValleyFog_Density | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 局部雾、峡谷 | 谷底辐射雾密度 |
| ValleyFog_HeightFalloff | Scalar | Atmosphere & Cells | 1/m | 0 .. 1 | 0.02 | BP_WorldStateManager | 局部雾、峡谷 | 离开谷底后密度指数衰减系数 |
| SeaFog_AdvectionBank | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 海岸雾、远岛 | 海雾带随近地风向岸内平流的浓度 |
| RainShaft_VirgaIntensity | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 云底、Niagara | 局部雨幕可见度，可在触地前蒸发 |
| Storm_SquallIntensity | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 云影、海况、风场 | 对流飑线权重，含无旋转风暴 |
| WeatherCell_WorldPos_Radius | Vector | Atmosphere & Cells | cm | [-10000000,-10000000,-10000000,0] .. [10000000,10000000,10000000,5000000] | [0,0,0,0] | BP_WorldStateManager | 风场、水体、Niagara | RGB 单体中心，A 影响半径，0 停用局部核 |
| WeatherCell_SwirlOrUpdraft | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 局部风、水面、树冠 | 单体旋转或上升气流的有效强度，形态由扩展指定 |
| Lightning_WorldPos_Intensity | Vector | Atmosphere & Cells | cm,权重 | [-10000000,-10000000,-10000000,0] .. [10000000,10000000,10000000,1] | [0,0,0,0] | BP_WorldStateManager | 闪电、局部光 | RGB 放电世界坐标，A 瞬时闪光强度 |
| Sky_SpecialPhenomenaIntensity | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 天空、VFX | 极光、超级单体或自定义异常的显示增益 |
| AmbientSkyLightAttenuation | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0.0644175 | BP_WorldStateManager | 天空光、海面、角色 | 天光损失比例，乘数为 1 减此值 |
| Shadow_SunHardness | Scalar | Atmosphere & Cells | 权重 | 0 .. 1 | 0.8509591 | BP_WorldStateManager | 方向光、角色 | 定向硬影保留量，0 为完全消隐 |
| Visibility_Distance_m | Scalar | Atmosphere & Cells | m | 50 .. 30000 | 23076.9230769 | BP_WorldStateManager | 海雾、远景、Niagara | 背景视距上限，局部消光可进一步缩短 |

### Layer 3 · Ocean & Surface（17）

| Name | Type | Category | Unit | Range | Default | Writer | Readers | Description |
|---|---|---|---|---|---|---|---|---|
| GlobalWetness | Scalar | Ocean & Surface | 饱和度 | 0 .. 1 | 0.05 | BP_WorldStateManager | 地形、观测站与遗迹、植被、角色 | 滞后于降水的表面含水量 |
| PuddleFillLevel | Scalar | Ocean & Surface | 填充率 | 0 .. 1 | 0 | BP_WorldStateManager | 地形、观测站与遗迹、水洼 | 洼地蓄水阈值，受排水与结冰影响 |
| RainStreakSpeed | Scalar | Ocean & Surface | cm/s | 0 .. 500 | 0 | BP_WorldStateManager | 观测站与遗迹、玻璃、角色 | 立面水痕沿下坡方向的速率 |
| SnowCoverage | Scalar | Ocean & Surface | 覆盖率 | 0 .. 1 | 0.08 | BP_WorldStateManager | 地形、观测站与遗迹、植被、角色 | 已积累的雪量，停雪后可保留 |
| SnowHeightBias_Z | Scalar | Ocean & Surface | cm | -5000 .. 5000 | 0 | BP_WorldStateManager | 地形、观测站与遗迹、植被 | 加到局部雪线世界 Z 上，负值降低雪线 |
| FrostIntensity | Scalar | Ocean & Surface | 强度 | 0 .. 1 | 0 | BP_WorldStateManager | 水面、观测站与遗迹、角色 | 结霜与冻膜权重 |
| RiverFlowSpeedScale | Scalar | Ocean & Surface | 倍率 | 0 .. 4 | 1 | BP_WorldStateManager | 河流、泡沫、Niagara | 乘以河段局部速度 |
| OceanWaveAmplitude | Scalar | Ocean & Surface | cm | 0 .. 1000 | 20.5912603 | BP_WorldStateManager | 海面、浮体、Niagara | 兼容镜像，等于 Ocean_WaveAmplitude |
| OceanFoamIntensity | Scalar | Ocean & Surface | 强度 | 0 .. 1 | 0.0444444 | BP_WorldStateManager | 海面、浪花 | 兼容镜像，等于 Ocean_WhitecapFoam |
| Ocean_BeaufortScale | Scalar | Ocean & Surface | Bft | 0 .. 12 | 2.4 | BP_WorldStateManager | 海面、飞沫 | 有效风海连续等级，按相邻锚点插值 |
| Ocean_SwellAmplitude_cm | Scalar | Ocean & Surface | cm | 0 .. 600 | 10 | BP_WorldStateManager | 海面、浮体 | 独立长涌浪振幅，允许风停后保留 |
| Ocean_WaveAmplitude | Scalar | Ocean & Surface | cm | 0 .. 1000 | 20.5912603 | BP_WorldStateManager | 海面、浮体、Niagara | 合成海浪等效振幅，供位移与浮力共用 |
| Ocean_WaveChoppiness | Scalar | Ocean & Surface | 权重 | 0 .. 1 | 0.24 | BP_WorldStateManager | 海面、泡沫 | 风浪尖锐度，限制水平挤压折叠 |
| Ocean_WhitecapFoam | Scalar | Ocean & Surface | 权重 | 0 .. 1 | 0.0444444 | BP_WorldStateManager | 海面、Niagara | 风驱白沫增益，礁石破浪另叠加 |
| Estuary_TideLevel_cm | Scalar | Ocean & Surface | cm | -1000 .. 1000 | -80 | BP_WorldStateManager | 河口、潟湖、岸线 | 相对平均海平面水位，正值高潮侧 |
| Estuary_FlowTurbulence | Scalar | Ocean & Surface | 权重 | 0 .. 1 | 0.25 | BP_WorldStateManager | 河流、潟湖、Niagara | 河海交汇湍流和浑浊泡沫遮罩增益 |
| Permafrost_SnowLine_Z | Scalar | Ocean & Surface | cm | -10000000 .. 10000000 | 200000 | BP_WorldStateManager | 雪峰、植被 | 季节雪线世界 Z，永久冰盖由地形遮罩保底 |

### Layer 4 · Seasons & Forest（10）

| Name | Type | Category | Unit | Range | Default | Writer | Readers | Description |
|---|---|---|---|---|---|---|---|---|
| Season_Continuous | Scalar | Seasons & Forest | 季 | 0 .. 4 | 1 | BP_WorldStateManager | 季节曲线、地形、树冠 | 春夏秋冬锚点为 0、1、2、3，4 等于 0 |
| SeasonWeight_Spring | Scalar | Seasons & Forest | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 地形、植被 | 嫩芽与返青权重 |
| SeasonWeight_Summer | Scalar | Seasons & Forest | 权重 | 0 .. 1 | 1 | BP_WorldStateManager | 地形、植被 | 盛叶与饱和绿权重 |
| SeasonWeight_Autumn | Scalar | Seasons & Forest | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 地形、植被 | 黄叶与落叶权重 |
| SeasonWeight_Winter | Scalar | Seasons & Forest | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 地形、植被 | 休眠与枯枝权重，不直接决定积雪 |
| FoliageDryness | Scalar | Seasons & Forest | 干燥度 | 0 .. 1 | 0.15 | BP_WorldStateManager | 草叶、树冠 | 长期枯黄程度，可与短期湿润并存 |
| Forest_AutumnHueShift | Scalar | Seasons & Forest | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 林冠、灌丛、Niagara | 秋色偏移量，按树种遮罩分配 |
| Forest_LeafDropRate | Scalar | Seasons & Forest | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 林冠、灌丛、Niagara | 落叶筛选比例与发射率权重 |
| Forest_CanopySnowLoad | Scalar | Seasons & Forest | 权重 | 0 .. 1 | 0 | BP_WorldStateManager | 林冠、灌丛、Niagara | 枝顶积雪与下垂负载 |
| Forest_CanopyWindTurbulence | Scalar | Seasons & Forest | 权重 | 0 .. 1 | 0.18 | BP_WorldStateManager | 林冠、灌丛、Niagara | 叠在主风之上的树冠扰动 |

### Layer 5 · Interaction & Style（8）

| Name | Type | Category | Unit | Range | Default | Writer | Readers | Description |
|---|---|---|---|---|---|---|---|---|
| PlayerWorldPos_Radius | Vector | Interaction & Style | cm | [-10000000,-10000000,-10000000,0] .. [10000000,10000000,10000000,2000] | [0,0,0,0] | BP_PlayerInteractionTracker | 植被、水面、雪地、Niagara | RGB 主角足底世界坐标，A 为交互半径，0 禁用 |
| PlayerVelocity_Speed | Vector | Interaction & Style | cm/s | [-10000,-10000,-10000,0] .. [10000,10000,10000,10000] | [0,0,0,0] | BP_PlayerInteractionTracker | 植被、水花、足迹、Niagara | RGB 主角世界速度，A 为速度模长 |
| Char_EnvLightSoftness | Scalar | Interaction & Style | 权重 | 0 .. 1 | 0.3 | BP_WorldStateManager | 写实角色、NPR角色 | 环境明暗过渡软化量 |
| Char_RimAttenuation | Scalar | Interaction & Style | 衰减率 | 0 .. 1 | 0.12 | BP_WorldStateManager | 写实角色、NPR角色 | 轮廓光抑制量，1 完全关闭 |
| Char_NPR_ShadowTint | Vector | Interaction & Style | 线性RGBA | [0,0,0,0] .. [1,1,1,1] | [0.84,0.9,1,0.24] | BP_WorldStateManager | NPR脸部、NPR衣发 | RGB 线性阴影乘色，A 为混合量 |
| Char_NPR_WetnessFaceMask | Scalar | Interaction & Style | 保留率 | 0 .. 1 | 0.12 | BP_WorldStateManager | NPR脸部 | 脸部允许通过的湿润比例，0 完全屏蔽 |
| Char_SnowAccumulationScale | Scalar | Interaction & Style | 倍率 | 0 .. 2 | 1 | BP_WorldStateManager | 写实角色、NPR角色 | 乘角色局部可积雪遮罩后限幅 |
| Observatory_WarmLightGain | Scalar | Interaction & Style | 倍率 | 0 .. 4 | 0.6 | BP_WorldStateManager | 观测站、角色 | 室内实灯、灯罩和窗边暖补光相对倍率 |

### Layer 6 · Experiment Slots（6）

| Name | Type | Category | Unit | Range | Default | Writer | Readers | Description |
|---|---|---|---|---|---|---|---|---|
| Custom_EnvScalar_01 | Scalar | Experiment Slots | 自定义 | -10000000.0 .. 10000000.0 | 0 | Active TA experiment / Sequencer / BP override | 实验材质、Niagara、BP | 空闲清零，租用方声明语义与单位 |
| Custom_EnvScalar_02 | Scalar | Experiment Slots | 自定义 | -10000000.0 .. 10000000.0 | 0 | Active TA experiment / Sequencer / BP override | 实验材质、Niagara、BP | 空闲清零，租用方声明语义与单位 |
| Custom_EnvScalar_03 | Scalar | Experiment Slots | 自定义 | -10000000.0 .. 10000000.0 | 0 | Active TA experiment / Sequencer / BP override | 实验材质、Niagara、BP | 空闲清零，租用方声明语义与单位 |
| Custom_EnvScalar_04 | Scalar | Experiment Slots | 自定义 | -10000000.0 .. 10000000.0 | 0 | Active TA experiment / Sequencer / BP override | 实验材质、Niagara、BP | 空闲清零，租用方声明语义与单位 |
| Custom_EnvVector_01 | Vector | Experiment Slots | 自定义 | [-10000000.0,-10000000.0,-10000000.0,-10000000.0] .. [10000000.0,10000000.0,10000000.0,10000000.0] | [0,0,0,0] | Active TA experiment / Sequencer / BP override | 实验材质、Niagara、BP | 空闲清零，租用方声明语义与单位 |
| Custom_EnvVector_02 | Vector | Experiment Slots | 自定义 | [-10000000.0,-10000000.0,-10000000.0,-10000000.0] .. [10000000.0,10000000.0,10000000.0,10000000.0] | [0,0,0,0] | Active TA experiment / Sequencer / BP override | 实验材质、Niagara、BP | 空闲清零，租用方声明语义与单位 |

## 材质函数与 HLSL 接线

每个函数内放置 **Collection Parameter**，集合固定为本契约包，按表中大小写命名并接到 Custom 节点同名输入。向量传完整 RGBA。下列每段都是独立的 Custom 节点函数体。局部纹理、网格遮罩和时间由 Function Input 传入。沿用 `Shaders/ExampleCustom.usf` 的 `/Project/ExampleCustom.usf` Include File Paths 和 `TAExampleTint` 调用约定，只有最后一段需要该 include。

### MF_WorldState_Wetness

输出 Float4 的 RGB 接线性 Base Color，A 接 Roughness。局部 `DryBC` 为 float3，`DryRoughness` 来自 ORM.G。`Retention` 为可润湿度，`Basin` 为越深越接近 1 的凹地遮罩，`UpMask` 排除立面。水痕 UV 沿向下为正的 V 轴减去累计位移除以每次重复长度，位移每帧增加 `RainStreakSpeed * DeltaSeconds` cm，强度乘 `RainIntensity`。

```hlsl
float wet = saturate(GlobalWetness * Retention);
float pool = smoothstep(1.0 - PuddleFillLevel, 1.05 - PuddleFillLevel, Basin);
pool *= saturate(UpMask) * (1.0 - FrostIntensity) * wet;
float rough = lerp(DryRoughness, min(DryRoughness, 0.26), wet);
return float4(DryBC * lerp(1.0, 0.74, wet), lerp(rough, 0.08, pool));
```

### MF_WorldState_Snow

输出 Float1 接雪层 Lerp 的 Alpha，先湿后雪。用未扰动世界法线 `NormalWS`，`WorldZ` 和局部雪线 `SnowLineZ` 同为 cm，后者默认接 Permafrost_SnowLine_Z，`CatchMask` 排除檐下、眼睛和关节。`IsCharacter` 为 0 或 1，角色可将雪线设到足底下方。霜层另按 `FrostIntensity` 提亮微粗糙度。

```hlsl
float up = smoothstep(0.28, 0.85, NormalWS.z);
float height = smoothstep(-50.0, 50.0, WorldZ - SnowLineZ - SnowHeightBias_Z);
float gain = lerp(1.0, Char_SnowAccumulationScale, IsCharacter);
return saturate(SnowCoverage * up * height * CatchMask * gain);
```

### MF_WorldState_Wind

输出 Float3 接 World Position Offset，单位 cm。`VC` 接 Vertex Color，`Seconds` 接 Time，`MaxBendCm` 为局部最大偏移。连续变频时用积分后的周期数代替时间乘频率，避免跳相。材质位移上限与包围盒同步。下例是背景风分支。林冠另将局部单体风叠入方向并用 Forest_CanopyWindTurbulence 调制细枝，保持根部权重为零。

```hlsl
float phase = 6.2831853 * (Seconds * WindGustFrequency + VC.b);
float sway = WindGustFrequency > 0 ? 0.7 + 0.2 * sin(phase) + 0.1 * VC.g * sin(3.0 * phase) : 0.7;
float bend = MaxBendCm * VC.r * (1.0 - VC.a) * sway;
return WindDirection_Strength.rgb * WindDirection_Strength.a * bend;
```

### MF_Char_StyleFusion

输出 Float4，RGB 为风格分支的线性表面色，A 为后续湿润函数使用的湿度。`IsNPR`、`IsFace` 是局部 0/1 输入，`NdotL` 为有符号光照点积，`Rim` 为局部轮廓光遮罩，`RimColor` 和 `BaseColor` 为 float3。写实分支保留 PBR 光照，避免把明暗分区重复烘入 Base Color。角色用返回的 A 替换湿润函数里的全局湿度，禁止重复相乘。

```hlsl
float width = lerp(0.02, 0.35, Char_EnvLightSoftness);
float shadow = 1.0 - smoothstep(-width, width, NdotL);
float3 tinted = TAExampleTint(BaseColor, Char_NPR_ShadowTint.rgb);
float3 surface = lerp(BaseColor, tinted, IsNPR * shadow * Char_NPR_ShadowTint.a);
surface += RimColor * Rim * (1.0 - Char_RimAttenuation) * IsNPR;
float wet = GlobalWetness * lerp(1.0, Char_NPR_WetnessFaceMask, IsNPR * IsFace);
return float4(surface, wet);
```

**WuWaRenderCore 边界。** 鸣潮（WuWa）、终末地（Endfield）、银之宫（SilverPalace）等风格共用环境输入，各自在 MI 调整本地 Ramp、Rim 和材质遮罩。制作工具读取 `UWuWaMaterialSettings.SurfacePart`，将 `EWuWaSurfacePart::Face` 映射为 IsFace，Eye 单独排除积雪。着色器不直接读取 UObject。写实角色可用 `1-Char_RimAttenuation` 缩放独立补光。风格输出先交给现有编码层，保留 `WuWaGBuffer` 七个 float4 输入 Emissive、EncodedNormal、EncodedBase、SurfaceColor、Motion、DeviceDepth、ToonData 的语义。不要把返回 A 当作已编码缓冲通道。描边由 bOutline、StencilMaterial、OutlineMaterial 管理，`WuWaOutlineStyle` 的 WidthStyle、AlphaWidth、DepthAndAlpha 均为顶点阶段 float4，禁止接像素深度或屏幕导数。
