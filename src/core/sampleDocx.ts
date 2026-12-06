import JSZip from 'jszip';

const SAMPLE_DOC_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>《单片机与嵌入式课程设计示例报告》</w:t></w:r></w:p>
    <w:p><w:r><w:t>1. C51 定时器 T0 电子时钟核心代码</w:t></w:r></w:p>
    <w:p><w:r><w:t>#include &lt;REGX52.H&gt;</w:t></w:r></w:p>
    <w:p><w:r><w:t>sbit LED = P1^0; // 低电平点亮</w:t></w:r></w:p>
    <w:p><w:r><w:t>void Timer0_Init(void) {</w:t></w:r></w:p>
    <w:p><w:r><w:t>    TMOD = 0x01;</w:t></w:r></w:p>
    <w:p><w:r><w:t>    TH0 = 0x3C; TL0 = 0xB0; // 50ms @ 12MHz</w:t></w:r></w:p>
    <w:p><w:r><w:t>    ET0 = 1; EA = 1; TR0 = 1;</w:t></w:r></w:p>
    <w:p><w:r><w:t>}</w:t></w:r></w:p>
    <w:p><w:r><w:t>说明：定时器采用方式 1（16 位定时），每 20 次中断满 1 秒。</w:t></w:r></w:p>
    <w:p><w:r><w:t>2. Python 串口数据采集脚本</w:t></w:r></w:p>
    <w:p><w:r><w:t>import serial</w:t></w:r></w:p>
    <w:p><w:r><w:t>def read_sensor(port: str = "COM3") -&gt; float:</w:t></w:r></w:p>
    <w:p><w:r><w:t>    with serial.Serial(port, 115200, timeout=1) as ser:</w:t></w:r></w:p>
    <w:p><w:r><w:t>        raw = ser.readline().decode().strip()</w:t></w:r></w:p>
    <w:p><w:r><w:t>        return float(raw) if raw else 0.0</w:t></w:r></w:p>
    <w:p><w:r><w:t>3. Rust 边缘节点心跳检查</w:t></w:r></w:p>
    <w:p><w:r><w:t>pub fn is_alive(uptime_ms: u64) -&gt; bool {</w:t></w:r></w:p>
    <w:p><w:r><w:t>    let threshold = 5_000;</w:t></w:r></w:p>
    <w:p><w:r><w:t>    uptime_ms &gt; threshold</w:t></w:r></w:p>
    <w:p><w:r><w:t>}</w:t></w:r></w:p>
    <w:sectPr/>
  </w:body>
</w:document>`;

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

export async function createSampleDocx(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', CONTENT_TYPES);
  zip.file('_rels/.rels', RELS);
  zip.file('word/document.xml', SAMPLE_DOC_XML);
  return zip.generateAsync({ type: 'uint8array' });
}
