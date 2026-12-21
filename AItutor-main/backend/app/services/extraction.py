"""
Text extraction utilities.

Given a path to an uploaded file, pull out plain text so it can be
chunked + embedded for the RAG pipeline.
"""
import pdfplumber
import docx


def extract_text_from_pdf(path: str) -> str:
    text_parts = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            page_text = page.extract_text() or ""
            text_parts.append(page_text)
    return "\n\n".join(text_parts).strip()


def extract_text_from_docx(path: str) -> str:
    document = docx.Document(path)
    paragraphs = [p.text for p in document.paragraphs if p.text.strip()]

    # Also pull text out of tables, since lecture notes often use them
    for table in document.tables:
        for row in table.rows:
            row_text = " | ".join(cell.text.strip() for cell in row.cells)
            if row_text.strip(" |"):
                paragraphs.append(row_text)

    return "\n".join(paragraphs).strip()


def extract_text_from_txt(path: str) -> str:
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        return f.read().strip()


def extract_text(path: str, file_type: str) -> str:
    """Dispatch to the right extractor based on file_type ('pdf' | 'docx' | 'txt')."""
    file_type = file_type.lower()
    if file_type == "pdf":
        return extract_text_from_pdf(path)
    if file_type in ("docx", "doc"):
        return extract_text_from_docx(path)
    if file_type == "txt":
        return extract_text_from_txt(path)
    raise ValueError(f"Unsupported file type for extraction: {file_type}")
