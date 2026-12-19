# Product Requirements Document (PRD): Vehok ShortForge

**Version:** 1.0 (MVP)  
**Domain / Brand:** `vehok.com`  
**Product Type:** Hybrid Desktop Application (Local Compute + Cloud AI Brain)  
**Target Platform:** Windows (`.exe`) ในเฟสแรก, macOS (`.dmg`) ในเฟสถัดไป  

---

## 1. Executive Summary & Value Proposition

**Vehok ShortForge** คือซอฟต์แวร์ติดตั้งบนคอมพิวเตอร์สำหรับครีเอเตอร์สายสารคดี ความรู้ และ Faceless YouTube ที่ช่วยแปลงวิดีโอขนาดยาว (Long-form) ให้เป็นวิดีโอสั้นแนวตั้ง (Shorts / Reels / TikTok) โดยใช้กระบวนการ **Index ภาพและเสียง แล้วเรียบเรียงสคริปต์ใหม่ตามเทมเพลตเฉพาะทาง**

* **Core Value Proposition:** *"Zero Upload, Zero Per-Minute Tax"* — ไม่ต้องเสียเวลาอัปโหลดไฟล์วิดีโอขนาดใหญ่ขึ้นคลาวด์ และไม่โดนหักเครดิตรายนาทีเหมือนเว็บ SaaS ทั่วไป
* **Business Advantage:** ใช้ทรัพยากรเครื่องผู้ใช้ (CPU/GPU/Storage) ในการอ่านไฟล์และเรนเดอร์ MP4 ทำให้ต้นทุนเซิร์ฟเวอร์ฝั่ง Vehok ต่ำมาก (Margin สูง) ขณะที่เก็บสูตร Prompt และระบบตัดเครดิตไว้บน Cloud เพื่อป้องกันการละเมิดลิขสิทธิ์

---

## 2. Target Audience

1. **YouTube Documentary & Knowledge Creators (Global & Thai):** ช่องที่เน้นเล่าเรื่องด้วยภาพ B-Roll, กราฟิก, หรือภาพประกอบ (ไม่ใช่แค่คนนั่งพูดหน้ากล้อง)
2. **Video Editors & Agencies:** ทีมตัดต่อที่ต้องผลิตคลิปสั้นจำนวนมากจากฟุตเทจต้นฉบับความละเอียดสูง (1080p / 4K) และต้องการความเร็วในการทำ Rough Cut ถึง Final Export
3. **Thai Content Creators:** ผู้ผลิตคอนเทนต์ไทยที่ต้องการระบบตัดคำภาษาไทยและจัดวางฟอนต์ซับไตเติล (CC) ที่สวยงามและแม่นยำกว่าแอปต่างประเทศ

---

## 3. Core User Journey & Functional Requirements (6-Step Workflow)

### Step 1: Project Import (Local)
* ผู้ใช้ลากวาง (Drag & Drop) ไฟล์วิดีโอต้นฉบับ (`.mp4`, `.mov`, `.mkv`) และไฟล์สคริปต์ (`.txt`, `.md`, `.srt`) เข้าสู่โปรแกรม
* **System Behavior:** อ่านไฟล์ตรงจาก Local Disk ไม่มีการอัปโหลดไฟล์วิดีโอต้นฉบับขึ้นเซิร์ฟเวอร์

### Step 2: Audio & Visual Indexing (Hybrid)
* **Local Processing:**
  * ใช้ **FFmpeg** แยกไฟล์เสียงขนาดเล็ก (`.mp3` บิตเรตต่ำ) และใช้ **Whisper** (Local หรือ API) แกะ Timecode ระดับคำ (Word-level Timestamp) หากผู้ใช้ไม่มีไฟล์ `.srt`
  * ใช้ **PySceneDetect** ตรวจจับการเปลี่ยนฉาก (Scene Cuts) และดึงภาพนิ่ง (Keyframe) ช็อตละ 1 ภาพ ย่อขนาดให้ไม่เกิน 512px (JPEG) เพื่อประหยัด Bandwidth
* **Cloud Processing:**
  * ส่งเฉพาะชุดภาพนิ่งขนาดเล็กและข้อความ Timecode ขึ้น **Vehok Cloud**
  * ใช้ Vision AI (เช่น Gemini Flash) สร้างคำอธิบายภาพ (Visual Description) ผูกกับ Timecode เก็บเป็น **Scene Index JSON**

### Step 3: Script Generation via Templates (Cloud Brain)
* ผู้ใช้เลือกเทมเพลตการเล่าเรื่องจากหน้าจอโปรแกรม:
  * **Viral Hook:** เปิดเรื่องด้วยคำถามหรือความจริงที่น่าตกใจ กระชับ 30–45 วินาที
  * **Documentary:** เล่าเรื่องมีจังหวะจะโคน เน้นข้อเท็จจริงและอารมณ์ร่วม 45–60 วินาที
  * **Knowledge / Listicle:** สรุปประเด็นเป็นข้อๆ เข้าใจง่าย 45–60 วินาที
* ผู้ใช้เลือกโหมดเสียงพากย์:
  * **Mode A (Original Audio Re-cut):** AI เรียงร้อยประโยคจากคำพูดเดิมในคลิปตามโครงสร้างเทมเพลต
  * **Mode B (AI Rewrite + TTS):** AI เขียนสคริปต์ใหม่ทั้งหมด + สร้างเสียงพากย์ผ่าน TTS API (เช่น ElevenLabs / Google TTS) แล้วดึงภาพจาก Scene Index มาจับคู่ให้ตรงเนื้อหา
* **System Behavior:** หักเครดิตจากบัญชีผู้ใช้บน Supabase และประมวลผลด้วย System Prompt สูตรเฉพาะบน Vehok Cloud

### Step 4: Story & Clip Review (Interactive UI)
* แสดงรายการเรื่องสั้นทั้งหมดที่ AI สกัดออกมาได้ (เช่น 5–10 เรื่อง จากคลิปยาว 15 นาที) พร้อมคะแนนประเมินความน่าสนใจ (Viral Score)
* ผู้ใช้สามารถ:
  * ติ๊กเลือก/ไม่เลือกเรื่องที่ต้องการผลิต
  * แก้ไขข้อความในสคริปต์หรือเปลี่ยนช็อตภาพที่ AI จับคู่ไว้ได้ด้วยตนเอง

### Step 5: Styling & Real-Time Preview (Local)
* ผู้ใช้ปรับแต่งองค์ประกอบกราฟิกแนวตั้ง (9:16):
  * **Layout / Card Style:** เต็มจอ (Full Crop), จอกลางพร้อมพื้นหลังเบลอ, หรือใส่กรอบหัวข้อด้านบน (Title Card)
  * **Typography & Color:** เลือกชุดสี (Brand Palette), ฟอนต์ (รองรับฟอนต์ไทยมาตรฐานและฟอนต์จากเครื่องผู้ใช้), ขนาดและตำแหน่งข้อความ
  * **Closed Captions (CC):** เปิด/ปิดซับไตเติล, เลือกสไตล์การไฮไลต์คำ (Word-by-word Highlight), และรองรับการตัดคำภาษาไทยอย่างถูกต้อง
* **System Behavior:** แสดงผลพรีวิวแบบ Real-time บนหน้าจอโปรแกรมโดยไม่กินโควตาเซิร์ฟเวอร์

### Step 6: Local Render & Export (Local)
* ผู้ใช้กดสั่ง Export (เลือกได้ทีละคลิป หรือ Batch Export ทั้งหมดพร้อมกัน)
* **System Behavior:** โปรแกรมนำ **JSON Blueprint** มาสั่งงาน **FFmpeg** (หรือ Remotion Local) ใช้ CPU/GPU ของเครื่องผู้ใช้เรนเดอร์เป็นไฟล์ `.mp4` (1080x1920, 30/60fps) ลงโฟลเดอร์ที่กำหนด

---

## 4. System Architecture & Tech Stack

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Desktop Client** | Electron + React (TypeScript) + Tailwind CSS | หน้าตา UI, จัดการไฟล์ในเครื่อง, พรีวิววิดีโอ |
| **Local Media Engine** | Bundled FFmpeg + PySceneDetect | แยกเสียง, ตัดช็อตภาพ, ใส่ซับ `.ass`, เรนเดอร์ MP4 |
| **Cloud API Gateway** | Next.js API Routes / Cloudflare Workers | รับ Request, ตรวจสอบ Auth Token, ซ่อนสูตร Prompt, เรียก AI API |
| **Database & Auth** | Supabase (PostgreSQL + Auth) | จัดการบัญชีผู้ใช้, License Key, ประวัติการตัดเครดิต |
| **AI Services** | Gemini Flash (Vision) + Claude / Gemini (Script) + Whisper | วิเคราะห์ภาพ, เขียนสคริปต์ตามเทมเพลต, แกะเสียง |
| **Payment & Licensing** | Lemon Squeezy (Merchant of Record) | รับชำระเงินทั่วโลก, จัดการ VAT, ส่ง Webhook เติมเครดิต |

---

## 5. Data Schema: JSON Blueprint (Cloud to Desktop)

เซิร์ฟเวอร์จะส่งโครงสร้างคำสั่งตัดต่อกลับมาให้โปรแกรมในเครื่องเรนเดอร์ตามรูปแบบนี้:

```json
{
  "project_id": "proj_98765",
  "clip_index": 1,
  "title": "ความลับของเครื่องยนต์เจ็ทที่คนส่วนใหญ่ไม่รู้",
  "template": "documentary",
  "audio_mode": "original_recut",
  "aspect_ratio": "9:16",
  "styling": {
    "card_template": "top_title_bar",
    "primary_color": "#FFD700",
    "font_family": "Kanit-Bold",
    "cc_enabled": true,
    "cc_style": "word_highlight"
  },
  "timeline": [
    {
      "order": 1,
      "source_start": "00:02:14.500",
      "source_end": "00:02:18.200",
      "visual_crop": "center",
      "subtitle_text": "คุณรู้ไหมว่าใบพัดเครื่องยนต์เจ็ทหนึ่งใบ รับแรงดึงมหาศาลแค่ไหน?"
    },
    {
      "order": 2,
      "source_start": "00:05:40.000",
      "source_end": "00:05:45.800",
      "visual_crop": "pan_left_to_right",
      "subtitle_text": "มันต้องทนความร้อนที่สูงกว่าจุดหลอมเหลวของตัวโลหะเองเสียอีก"
    }
  ]
}
```

---

## 6. Security & Anti-Piracy Requirements

1. **Cloud-Only Prompting:** ห้ามเก็บ System Prompt หรือ Logic การคิดสคริปต์ไว้ในโค้ดฝั่ง Electron เด็ดขาด ต้องประมวลผลผ่าน API เท่านั้น
2. **JWT Authentication:** ทุก Request ที่ส่งจาก Desktop App ไปยัง Vehok Cloud ต้องแนบ Access Token ที่ผูกกับ Session ของ Supabase
3. **Rate Limiting & Payload Cap:** จำกัดขนาดรูปภาพ Keyframe ที่ส่งขึ้น Cloud และตั้ง Rate Limit ต่อบัญชีเพื่อป้องกันการยิง API รัวๆ จนต้นทุนบานปลาย

---

## 7. Monetization & Pricing Strategy

* **Free Trial:** ดาวน์โหลดโปรแกรมฟรี ได้รับ 3 เครดิตเริ่มต้น (สร้างคลิปสั้นได้ 3 คลิป มีลายน้ำ `vehok.com` เล็กๆ มุมจอ)
* **Creator Monthly ($15 / เดือน):** ได้รับ 100 เครดิต/เดือน ไม่มีลายน้ำ, ปลดล็อกทุกเทมเพลต (Viral / Documentary / Knowledge) และ Batch Export
* **Pro Lifetime — BYOK ($69 จ่ายครั้งเดียว):** ปลดล็อกตัวโปรแกรมตลอดชีพ ไม่จำกัดการเรนเดอร์ โดยผู้ใช้สามารถนำ API Key (Gemini / Claude / ElevenLabs) ของตัวเองมาใส่ในหน้า Settings ได้ (ต้นทุน AI ฝั่ง Vehok = $0)

---

## 8. Development Milestones (MVP Roadmap)

| Phase | ระยะเวลา | Deliverables (สิ่งที่ต้องส่งมอบ) |
| :--- | :--- | :--- |
| **Phase 1: Core Pipeline** | สัปดาห์ที่ 1–3 | รัน Script ทดสอบ Local FFmpeg + PySceneDetect + Vision AI + JSON Blueprint ให้เรนเดอร์คลิป 9:16 พร้อมซับไทย/อังกฤษออกมาได้จริง |
| **Phase 2: Desktop UI & Cloud** | สัปดาห์ที่ 4–6 | สร้างหน้าจอ Electron ครบ 6 ขั้นตอน, เชื่อมระบบ Login/Credits บน Supabase และเชื่อม Cloud API |
| **Phase 3: Polish & Payment** | สัปดาห์ที่ 7–8 | เพิ่มเทมเพลตการ์ด/ฟอนต์ 5 แบบ, เชื่อม Lemon Squeezy, ทำหน้า Landing Page บน `vehok.com` พร้อมไฟล์ติดตั้ง Windows (`.exe`) |
| **Phase 4: Beta Launch** | สัปดาห์ที่ 9–10 | ทดสอบใช้งานจริงกับช่อง YouTube ของตัวเอง 10–20 คลิปเพื่อเก็บและแก้บั๊ก ก่อนเปิดขายจริงบน Product Hunt และกลุ่มครีเอเตอร์ |

---

## 9. Key Performance Indicators (KPIs)

* **Technical:** เวลาในการ Index คลิปยาว 15 นาที ต้องไม่เกิน 2 นาที / เวลาเรนเดอร์คลิปสั้น 60 วินาทีบนเครื่องทั่วไปต้องไม่เกิน 30 วินาที
* **Unit Economics:** ต้นทุน AI API เฉลี่ยต่อการสร้างคลิปสั้น 1 คลิป ต้องไม่เกิน $0.05 (ประมาณ 1.70 บาท)
* **Business:** อัตราการเปลี่ยนจาก Free Trial เป็นผู้ใช้จ่ายเงิน (Conversion Rate) มากกว่า 5% ภายใน 90 วันแรกหลังเปิดตัว