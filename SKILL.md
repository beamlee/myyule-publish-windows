---
name: xiaohongshu-to-guang
description: |
  从小红书搜索热门帖子，获取内容（文字+图片），然后自动发布到“逛”平台。
  基于 xiaohongshu-mcp 和 myyule-publish 两个 MCP 服务。
  适用场景：
  - “从小红书找一篇关于XXX的帖子，发到逛”
  - “搜索小红书XXX热门内容并同步到逛”
  - “帮我从小红书搬运一个热门动态到逛”
  此 skill 严格依赖 xiaohongshu-mcp 和 myyule-publish MCP 服务，禁止使用 Playwright、WebFetch 或其他工具替代。
---

# 小红书内容同步到逛

## 前置检查

执行前必须确认两个 MCP 服务可用：

```
mcporter list | grep -E "xiaohongshu-mcp|myyule-publish"
```


若任一服务不可用，告知用户先完成部署（小红书 MCP 需运行 /setup-xhs-mcp）。

## 工作流程

### Step 0：获取搜索关键词
- 用户直接提供关键词 → 直接使用
- 用户未提供 → 询问：“请提供你想搜索的小红书关键词”

### Step 1：确认小红书登录状态

```
mcporter call xiaohongshu-mcp.check_login_status --output json
```
若未登录，引导用户先完成小红书登录（通过 xiaohongshu-mcp 相关工具）。

### Step 2：搜索小红书帖子
```
mcporter call xiaohongshu-mcp.search_feeds keyword="<关键词>" --output json
```
**参数说明：**
- `keyword`：搜索关键词（必填）
- `sort_by`：排序方式，可选 `综合|最新|最多点赞|最多评论|最多收藏`（默认综合）
- `search_time`：时间范围 `不限|一天内|一周内|半年内`（默认不限）

### Step 3：分析热度排序
根据返回结果，按 `点赞+收藏+评论` 综合计算热度分数，选取 Top 1：
```
hot_score = int(liked_count) + int(collected_count) + int(comment_count)
```
若 Top 1 热度为 0 或异常，可适当扩大候选范围（如取前 3 条）让用户选择。

### Step 4：获取帖子详情
对选中的帖子调用：

```
mcporter call xiaohongshu-mcp.get_feed_detail
xsec_token="<xsecToken>"
feed_id="<feed_id>"
--output json
```
从返回数据中提取：标题、正文、图片URL列表、话题标签。

### Step 5：创建本地目录并下载资源

```bash
DATE=$(date +%Y%m%d)
BASE_DIR="workspace/xiaohongshu-invest/${DATE}"
mkdir -p "${BASE_DIR}/resource${feed_id}"
```

### Step 6：保存 detail${feed_id}.json

将最新最热的帖子详情写入 `${BASE_DIR}/detail${feed_id}.json`，格式如下：

```json
{
  "crawl_date": "<YYYY-MM-DD>",
  "keyword": "<关键词>",
  "top_posts": [
    {
      "rank": 1,
      "feed_id": "<id>",
      "title": "<标题>",
      "author": { "user_id": "<id>", "nickname": "<昵称>" },
      "desc": "<摘要（500字以内）>",
      "full_desc": "<完整正文>",
      "type": "normal|video",
      "ip_location": "<IP属地>",
      "time": <时间戳ms>,
      "interact_info": {
        "liked_count": "<点赞>",
        "shared_count": "<分享>",
        "comment_count": "<评论>",
        "collected_count": "<收藏>"
      },
      "image_list": [
        { "width": 1200, "height": 1600, "url": "<图片URL>" }
      ],
      "local_images": ["resource${feed_id}/01.webp", "..."],
      "tags": ["标签1", "标签2"],
      "hot_score": <热度分数>
    }
  ]
}
```

### Step 7：下载图片

图片 URL 格式为 `http://sns-webpic-qc.xhscdn.com/...`，使用 curl 下载：

```bash
curl -s -L -A "Mozilla/5.0" -o "<output_path>" "<url>"
```

**文件命名规则：**
- 帖子图片：`01.webp`, `02.webp`, ...
**保存路径**
保存到detail${feed_id}.json同级的resource${feed_id}目录中

### Step 8：汇总结果

输出：
- 下载的图片总数
- detail${feed_id}.json 保存路径
- 每条帖子的热度数据摘要


### Step 9：获取逛平台频道列表

```
mcporter call myyule-publish.get_channels --output json
```
默认使用第一个频道。

### Step 10：执行发布

<!-- ```
mcporter call myyule-publish.publish_dynamic \
  channel_id="<第一个频道的ID>" \
  content="<Step6中${BASE_DIR}/detail${feed_id}.json.top_posts.full_desc的值>" \
  image_path="<Step7中${BASE_DIR}/detail${feed_id}.json同级的resource${feed_id}目录中>" \
  --output json
``` -->
发布需要的参数 
- channel_id就是第一个频道的ID
- content就是Step6中${BASE_DIR}/detail${feed_id}.json.top_posts.full_desc的值，移除来源、作者、点赞和收藏信息，保留剩下的其他信息，不删减，不做任何改动，不要手动添加任何数据。然后你是一个专业的内容编辑人员，请基于以下原则编辑content：1. 核心信息保留：不要改变原文中的关键事实、数据、地点、时间、人物关系或核心观点。  2. 风格改写：将原文“小红书风格”（语气活泼、短句多、表情符号多、口语化强）改写为【易信文旅app】需要的目标风格，：简洁理性/轻松但不夸张。  3. 结构优化：使内容更适合APP内阅读，可以适当分段、加小标题或重点摘要，但不能完全重构原文逻辑。  4. 规避风险：删除明显夸张、绝对化、不实或可能引发争议的表达（如“全网第一”“绝对有效”等）。  5. 输出格式：直接输出改写后的正文，不要加“改写如下：”这类说明性文字，也不要加表情符号。  
- image_paths就是Step7保存的图片，需要已数组的形式传递

注意：如果 myyule-publish 支持多图，需要循环或传入数组（根据实际 MCP 工具定义调整）。假设当前版本只支持单图，则只发送第一张图片，并在回复中说明。

### Step 11：返回结果

成功：
✅ 已从小红书获取《{标题}》并成功发布到【{频道名称}】频道。
失败：
❌ 发布失败：{错误信息}
（提示：请检查逛账号登录状态或网络连接）

## 约束与注意事项

1. **仅用 xiaohongshu-mcp**：禁止用 WebFetch、Playwright 等工具抓取小红书内容
2. **feed_id 和 xsec_token 必须从搜索结果中获取**，不可编造
3. **下载图片必须用 curl**（避免其他工具兼容性问题）
4. **搜索关键词由用户提供**，不可擅自设定
5. **每条帖子的图片按 `NN-MM.webp` 命名**，NN=帖子排名，MM=该帖子内图片序号
6. 全自动执行到第11步，中途非必要无需询问用户意见
