import JSZip from "jszip";

/** Tiny, valid PDF with one text page per entry of `pages`. */
export function makePdf(pages: string[][]): Uint8Array {
  const objs: string[] = [];
  const add = (o: string) => objs.push(o) && objs.length;
  const catalog = add("");
  const pagesObj = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pageIds: number[] = [];
  for (const lines of pages) {
    const esc = (s: string) => s.replace(/[\\()]/g, (c) => "\\" + c).replace(/[^\x20-\x7e]/g, "");
    const content = "BT /F1 12 Tf 40 750 Td 16 TL " + lines.map((l) => `(${esc(l)}) Tj T*`).join(" ") + " ET";
    const stream = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    pageIds.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] /Contents ${stream} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let pdf = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

/** PDF whose pages carry no text operators at all (a "scan"). */
export function makeImageOnlyPdf(pageCount: number): Uint8Array {
  return makePdf(Array.from({ length: pageCount }, () => []));
}

type Block = { kind: "h" | "p"; text: string } | { kind: "ol" | "ul"; items: string[] } | { kind: "table"; rows: string[][] };

/** Minimal OOXML .docx (mammoth reads it) — headings, paragraphs, lists, tables. */
export async function makeDocx(blocks: Block[]): Promise<Uint8Array> {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const para = (text: string, extra = "") => `<w:p>${extra}<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
  let body = "";
  for (const b of blocks) {
    if (b.kind === "h") body += para(b.text, `<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>`);
    else if (b.kind === "p") body += para(b.text);
    else if (b.kind === "ol" || b.kind === "ul")
      body += b.items.map((t) => para(t, `<w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="${b.kind === "ol" ? 1 : 2}"/></w:numPr></w:pPr>`)).join("");
    else if (b.kind === "table") body += `<w:tbl>${b.rows.map((r) => `<w:tr>${r.map((c) => `<w:tc>${para(c)}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
  }
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`
  );
  zip.file(
    "word/numbering.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`
  );
  return new Uint8Array(await zip.generateAsync({ type: "uint8array" }));
}

export const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
export const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0]);

export const SYLLABUS_LINES = [
  "MODULE 1",
  "Introduction to Data Structures",
  "1. Explain the concept of abstract data types with suitable examples.",
  "2. Define arrays and describe row-major and column-major representation.",
  "3. Write a C program to implement a stack using arrays and explain push and pop.",
  "4. Discuss the applications of queues in operating systems.",
  "MODULE 2",
  "Linked Lists",
  "5. Compare singly, doubly and circular linked lists with diagrams.",
  "6. Write functions to insert and delete a node at the front of a singly linked list.",
];
