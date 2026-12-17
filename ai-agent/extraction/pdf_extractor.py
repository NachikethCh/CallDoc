
from pathlib import Path
from pypdf import PdfReader


def extract_text_from_pdf(pdf_path: str) -> str:
    """
    Extract text from a PDF medical document.
    This version supports text-based PDFs.
    """

    file_path = Path(pdf_path)

    if not file_path.exists():
        raise FileNotFoundError(
            f"PDF file not found: {file_path}"
        )

    if file_path.suffix.lower() != ".pdf":
        raise ValueError("Please provide a PDF file.")

    reader = PdfReader(str(file_path))

    extracted_pages = []

    for page_number, page in enumerate(reader.pages, start=1):
        page_text = page.extract_text() or ""

        if page_text.strip():
            extracted_pages.append(
                f"--- Page {page_number} ---\n{page_text}"
            )

    full_text = "\n\n".join(extracted_pages)

    if not full_text.strip():
        raise ValueError(
            "No readable text found. This PDF may be scanned "
            "and require OCR."
        )

    return full_text


if __name__ == "__main__":

    pdf_path = input("Enter the medical PDF file path: ").strip()
    pdf_path = pdf_path.strip('"')

    try:
        text = extract_text_from_pdf(pdf_path)

        print("\nPDF TEXT EXTRACTED SUCCESSFULLY!\n")
        print(text)

    except Exception as error:
        print("\nPDF extraction failed:")
        print(type(error).__name__, str(error))
