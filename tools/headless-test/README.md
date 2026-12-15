# tModLoader 无窗口自测

在开发仓根目录运行。需要 Node.js 24、.NET 8 运行时、与校验时一致的 tModLoader 和本次通过 `validate_mod` 的工程。只运行信任的代码。存档和加载器副本用于分离测试数据，无法限制模组访问本机文件。

```sh
node tools/headless-test/run.ts your_mods/clay_recipe recipe 7
node tools/headless-test/run.ts your_mods/clay_recipe world
```

第一条命令先加载空白对照，再加载工程和 LabObserver。它核对配方归属、唯一性、材料、数量、配方组、工作台和条件。参数 7 表示 7 个泥土块合成 1 个黏土块。改用 8 个后重新校验，并把命令末尾的 7 换成 8。当前示例仅覆盖无外部依赖的工程。

第二条命令使用 LabTick。它新建小世界，在零玩家时观察更新计数，接通模拟连接后观察计数变化，断开后复查。保存并退出后，脚本把世界和模组数据一起复制到新目录，用新进程重读探针的检查点。模拟连接不包含玩家角色。检查点只证明探针的数据得到保存。

脚本输出本轮临时目录。每次启动的参数、进程号、退出状态在 `status.json`，加载集合与摘要在 `packages.json`，回执在 `save/observed.json` 或 `save/result*.json`。出错时保留现场。确认进程退出后可移除本轮临时目录。源码变化、版本或摘要不符时重新校验。脚本不会安装被测包或探针。

## 其他配方

在绑定工程的 `.preview/recipes.json` 里写出预期的全部配方，按注册顺序排列。用当前 tML 的物品编号和工程内部名。下例对应示例工程。

```json
[{"owner":"EarthToClay","active":true,"product":133,"quantity":1,"ingredients":[{"type":2,"count":7}],"tiles":[],"conditions":0,"groups":[]}]
```

运行 `node tools/headless-test/run.ts your_mods/clay_recipe recipes`。独立探针比对模组归属、产物、材料、工作台、条件数和配方组。空清单不能通过。配方表不能证明实际扣料。

## 开发仓回归

`node scripts/acceptance/tml.mjs <tML目录> <已建测试目录>` 复制示例，依次检查正常注册、去掉注册、恢复注册和世界冷读。用 `node --test scripts/headless-runner.test.mjs` 跑离线检查。

## 来源

LabTick 中的 [HeadlessLink.cs](https://github.com/csyyywy/terraria-dev-skills/blob/59c857c24845d6f3f01a265df5d230a0d7a5bd00/terraria-headless-test/resources/bridge/HeadlessLink.cs) 按 MIT 许可复用，许可全文在 [HeadlessLink.LICENSE](LabTick/HeadlessLink.LICENSE)。其余探针与运行脚本来自本项目的独立测试原型。
