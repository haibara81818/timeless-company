# -*- coding: utf-8 -*-
"""生成《拾光伴》产品说明计划书（知乎黑客松 S3 提交用）。"""

from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

CN = "微软雅黑"
INK = RGBColor(0x1F, 0x29, 0x37)
GRAY = RGBColor(0x6B, 0x72, 0x80)
ACCENT = RGBColor(0xC2, 0x56, 0x0E)

doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21.0), Cm(29.7)
sec.left_margin = sec.right_margin = Cm(2.5)
sec.top_margin = Cm(2.2)
sec.bottom_margin = Cm(2.0)

style = doc.styles["Normal"]
style.font.name = CN
style.font.size = Pt(10.5)
style.element.rPr.rFonts.set(qn("w:eastAsia"), CN)


def run(p, text, size=10.5, bold=False, color=INK, font=CN):
    r = p.add_run(text)
    r.font.name = font
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.color.rgb = color
    r._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), font)
    return r


def body(text, after=6):
    p = doc.add_paragraph()
    p.paragraph_format.line_spacing = 1.55
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    run(p, text)
    return p


def bullet(text):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.line_spacing = 1.5
    p.paragraph_format.space_after = Pt(3)
    run(p, text)
    return p


def h1(text, num):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(16)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.keep_with_next = True
    run(p, num + "  ", 15, True, ACCENT)
    run(p, text, 15, True, INK)
    pPr = p._p.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    b = OxmlElement("w:bottom")
    b.set(qn("w:val"), "single")
    b.set(qn("w:sz"), "6")
    b.set(qn("w:color"), "E5E7EB")
    pBdr.append(b)
    pPr.append(pBdr)
    return p


def code(lines):
    p = doc.add_paragraph()
    p.paragraph_format.left_indent = Cm(0.4)
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.line_spacing = 1.2
    for i, line in enumerate(lines):
        if i:
            run(p, "\n", 9)
        run(p, line, 9, font=CN)
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), "F3F4F6")
    pPr.append(shd)


def table(headers, rows, widths):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    for i, h in enumerate(headers):
        c = t.rows[0].cells[i]
        c.text = ""
        run(c.paragraphs[0], h, 9, True)
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:color"), "auto")
        shd.set(qn("w:fill"), "EEF2F7")
        c._tc.get_or_add_tcPr().append(shd)
    for row in rows:
        cells = t.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = ""
            run(cells[i].paragraphs[0], v, 9, color=RGBColor(0x37, 0x41, 0x51))
    for r in t.rows:
        for i, c in enumerate(r.cells):
            c.width = Cm(widths[i])
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


# ---------------- 封面 ----------------
for _ in range(4):
    doc.add_paragraph()
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run(p, "知乎黑客松 S3 · 湾区共创季", 11, color=GRAY)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run(p, "《拾光伴》", 34, True)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run(p, "产品说明计划书", 16, color=ACCENT)
p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
p.paragraph_format.space_before = Pt(18)
run(p, "不劝老人放下手机，给他一件更想做的事。", 11, color=GRAY)
for _ in range(6):
    doc.add_paragraph()
for k, v in [("参赛赛道", "AI × 陪伴与交互"), ("作品形态", "纯网页 Demo（静态、可离线）"),
             ("团队名称", "（待填）"), ("团队成员", "（待填）"), ("提交日期", "2026 年 12 月")]:
    p = doc.add_paragraph(); p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(4)
    run(p, k + "　", 10, color=GRAY)
    run(p, v, 10)

doc.add_page_break()

# ---------------- 1 ----------------
h1("项目概览", "一")
body("拾光伴是一个面向独居老人的主动式陪伴 Agent。它不做“等老人来问”的陪聊，而是在老人刷累了手机的那一刻，递上一件十五分钟内能做完的小事：下楼摘槐花、去同乡的店里买把折耳根、走到小区棋桌坐一会儿。")
body("产品形态是三块屏：老人端（平板，大字、语音、只有一张卡）、子女端（只收一句话的周报）、调度台（给运营看提议分与事件流）。作品为纯静态网页，可离线运行，评委打开链接即可完整体验。")

# ---------------- 2 ----------------
h1("核心创作思路：目标用户与真实痛点", "二")
body("我们观察的两类老人，处境看起来相反，每一天的结构却一样：没有一件非做不可的事。")
table(["维度", "随迁老人", "留守老人"],
      [["处境", "从县城搬进大城市，住进高层", "留在原单位家属院，熟人陆续离开"],
       ["缺什么", "熟悉的地方", "还在的人"],
       ["日常", "不敢走远，怕迷路", "走得到，但没人可找"],
       ["共同点", "一天里没有一件非做不可的事", "同左"]],
      [2.4, 6.6, 6.6])
body("短视频不是敌人，它只是“没事可做”时唯一伸手可及的东西。所以产品的目标不是“防沉迷”，而是提供替代品。")
body("我们也排除了“陪聊”路线，原因有三：聊天不产生行为；老人用不了复杂界面；面对标准普通话的 AI，口音、不识字、怕说错会带来强烈的语言羞耻。")

# ---------------- 3 ----------------
h1("核心体验与使用步骤", "三")
body("老人端只有一个交互：一句话 + 一张卡 + 两个按钮。没有菜单、没有搜索、没有设置，所有配置都在子女端完成。")
code([
    "【今天 20 分钟】去买把折耳根",
    "去哪：李记川菜馆（步行 8 分钟）",
    "为什么是这：老板自贡人，你们说一样的话",
    "顺带：问问他怎么拌",
])
body("被拒绝不换话题，而是“同一件事降一级”：")
table(["级", "做什么", "例子（由头：槐花）"],
      [["L4", "出门做", "下楼摘槐花，二十分钟"],
       ["L3", "到门口", "阳台上闻闻，看看"],
       ["L2", "室内做", "泡杯槐花茶，我听您说"],
       ["L1", "一起听", "看去年拍的照片，听段《锁麟囊》"],
       ["L0", "只陪", "不说话，我在"]],
      [1.6, 3.6, 10.4])
body("三条规则：一次只降一级，不跳级；由头不变，只把动作变小；降到 L0 当天不再提，第二天从更低一级开始。")
body("完成之后打卡，事件进入“记忆”，并生成子女端的一句话周报。运行环境：任意现代浏览器（Chrome / Edge / Safari），无需安装、无需联网。")
body("老乡地图下方附“本周小区活动”（合唱队、棋桌、早市），补上 L3 的“查到时间”，也把老人从家里引到具体的时间地点。")

# ---------------- 4 ----------------
h1("技术实现方案", "四")
body("整体是“规则引擎 + 状态机 + 模板库”的组合，大模型只负责措辞，不负责决定说什么、什么时候说。")
body("提议分（决定此刻该不该开口）：")
code([
    "提议分 = 0.28×无聊度 + 0.22×情感权重 + 0.18×可行性",
    "       + 0.12×新鲜度 + 0.15×健康收益 + 0.10×情绪 − 0.30×打扰成本",
])
table(["因子", "数据来源", "作用"],
      [["无聊度", "连续刷屏时长", "越久越该开口"],
       ["情感权重", "多久没和子女通话、念叨过的事", "决定“说什么”"],
       ["可行性", "腿疼、时间太晚、血压偏高", "决定“能不能做”"],
       ["新鲜度", "本周出门次数", "避免重复同一件事"],
       ["健康收益", "当日步数", "久坐时提高权重，有上限"],
       ["当前情绪", "语音感知（个体基线）", "越低落越该陪，同时越难出门"],
       ["打扰成本", "今日开口次数、被拒次数", "防止变成一个闹钟"]],
      [2.6, 7.0, 6.0])
body("工程结构：index.html + style.css + 三个 JS 模块（数据层 / 引擎 / 界面），数据全部为本地 JSON，无后端、无第三方依赖。语音使用浏览器 Web Speech API，不可用时静默降级，不影响流程。")
body("长期记忆不是把聊天记录拼进提示词，而是三层结构：")
bullet("事实（facts）：健康、喜好、家人，每条带来源原话与时间；同一主题视为更新并保留历史，例如“腿疼”→“腿疼好点了”。")
bullet("事件（events）：哪天完成了哪件小事，用来支撑“上次您说……”这类表达。")
bullet("检索（recall）：每次生成只取最近、最相关的 8 条事实注入提示词，并明确要求模型“没有的不要编”。")
bullet("锚点（anchor）：一句话人生故事（“老家院子里种了十几盆栀子花”），由她本人或子女补充；生成时套用“锚点 + 时间/季节 + 开放式问题”，例如“您说的栀子花，这会儿该开花了吧？”")
body("记忆在界面上可见、可删；原型阶段存在浏览器本地，生产环境应放服务端加密库，并按最小必要原则读取。")
body("跨设备用「家庭码 + 云端快照」：老人端生成 8 位码，子女端输入同一个码，记忆与锚点通过 Netlify Blobs 同步；本地优先，断网照常可用，联网后自动上行。")
bullet("家庭码是唯一凭证：不做账号体系，码丢了数据找不回。")
bullet("云端只存一份 JSON 快照，不含原始音频；后续需要账号、加密与撤销机制。")
body("语音情绪不训练分类器，做“个体基线 + 偏离度”：首次使用时采集老人平常说话的声学特征（音高、语速、停顿、能量），之后每次只算相对自己基线的偏离，输出四档状态（精神不错 / 平常 / 有点累 / 情绪低）。")
bullet("只在浏览器本地计算，不录音、不上传，原始音频不落盘。")
bullet("只报趋势：连续三天偏离才在子女端提示一句，单日波动不报。")
bullet("不做情绪诊断，不给她打分；子女看到的是一句话，不是曲线。")

# ---------------- 5 ----------------
h1("使用的知乎开放能力", "五")
body("我们已安装并完成 zhihu-cli 授权，使用“问题推荐”能力做过一轮真实用户调研，例如：")
bullet("《老人宁愿独居也不去养老院，子女到底该尊重他的自由，还是该硬替他做安全的选择？》——支撑“不替老人做决定”的产品原则。")
bullet("《农村的老人为什么都不太喜欢去城里住？》——直接对应“随迁老人”这一目标用户。")
body("已接入知乎热榜：通过 zhihu-cli 拉取当日榜单，做成“话题卡”。热榜不能原样推给老人——事故、伤亡、诈骗类内容先过滤，只留科技、文化、教育、趣闻，再按记忆里的兴趣挑选，最后说成一句人话。")
body("榜单按快照使用（开放接口每日额度有限）：线上生产应改为服务端定时刷新 + 缓存，前端只读缓存，避免把 Access Secret 放进浏览器。下一步把知乎搜索接成同一条通道，子女端接入知乎 OAuth 完成家庭绑定，同时参与人气奖。")

# ---------------- 6 ----------------
h1("与社区生态、参赛主题的契合度", "六")
body("刘看山是一只好奇的小狐狸，“提问”本来就是它的性格。我们让它做“先到过的人”：先替老人把周围摸熟，再回来领她走一趟。这与赛道“数字伙伴、情感陪伴 Agent、结合刘看山 IP”的方向直接对应。")
body("内容层面，知乎社区本身沉淀了大量关于养老、代际沟通、方言与故乡的讨论；拾光伴把这些线上讨论变成线下的一个小动作，形成“内容—行动—再分享”的闭环。")

# ---------------- 7 ----------------
h1("实际价值", "七")
body("对老人：屏幕时间下降，出门次数、主动发起对话次数上升；被拒绝三次也不会被放弃。")
body("对子女：收到的是一句话而不是折线图，低打扰、可行动。")
body("对社区与业务：可复制的“小事卡 + 老乡地图”模板，能接入社区养老、银发内容与本地生活场景。")

# ---------------- 8 ----------------
h1("边界、风险与后续计划", "八")
bullet("不做医疗诊断，跌倒等紧急情况只通知家属，不承诺救援时效。")
bullet("不向子女报告屏幕时长，健康数据仅用于调整提议，老人可一键关闭。")
bullet("子女端只收“今天出没出门、身体怎么样、她有没有话说”，不推送逐条行为流水。")
bullet("不匹配陌生人，不做老乡群，不公开“同乡”标签。")
bullet("后续：接入 HealthKit / Health Connect；小事库从 5 张扩到 30 张；老乡地图接真实 POI；子女端做小程序。")

# ---------------- 9 ----------------
h1("交付与体验说明", "九")
table(["项目", "内容"],
      [["体验链接", "https://shiguangban.netlify.app"],
       ["测试账号", "无需登录"],
       ["演示视频", "（链接）"],
       ["开源仓库", "（可选）"],
       ["运行环境", "Chrome / Edge 最新版，桌面或平板浏览器"]],
      [3.6, 12.0])
body("评委体验路径：打开链接 → 点右上角「播放演示」→ 约 40 秒走完“刷屏 → 提议 → 拒绝 → 退让 → 接受 → 打卡 → 次日 → 子女周报”；也可点「调度台」拖动滑杆，观察提议分实时变化。")

doc.save(r"F:\mysustech\黑客松\拾光伴_产品说明计划书.docx")
print("saved")

