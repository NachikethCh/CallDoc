
import json

from extraction.pdf_extractor import extract_text_from_pdf
from extraction.medical_extractor import extract_medical_document
from extraction.patient_review import review_medical_information


def process_medical_pdf(pdf_path: str):

    print("\nSTEP 1: Reading PDF document...")

    document_text = extract_text_from_pdf(pdf_path)

    print("PDF text extraction completed.")

    print("\nSTEP 2: Extracting medical information with Groq...")

    extracted_data = extract_medical_document(document_text)

    print("\nSTEP 3: Medical extraction completed.")

    print("\nSTEP 4: Patient review and confirmation...")

    review_result = review_medical_information(extracted_data)

    return {
        "original_pdf": pdf_path,
        "verification_status": review_result["verification_status"],
        "extracted_information": extracted_data,
        "patient_confirmed": review_result["confirmed"]
    }


if __name__ == "__main__":

    pdf_path = input("Enter medical PDF path: ").strip()
    pdf_path = pdf_path.strip('"')

    try:
        result = process_medical_pdf(pdf_path)

        print("\n========== CALLDOC FINAL RESULT ==========")
        print(json.dumps(result, indent=4, ensure_ascii=False))

        print("\n==========================================")

        if result["patient_confirmed"]:
            print("Patient confirmed the extracted information.")
            print("Ready for the next stage: saving verified records.")
        else:
            print("Patient did not confirm the extracted information.")
            print("The record remains pending.")

        print("\nNo information has been saved to PostgreSQL or Hindsight yet.")

    except Exception as error:
        print("\nDocument processing failed:")
        print(type(error).__name__, str(error))
