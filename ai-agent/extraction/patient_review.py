
def review_medical_information(extracted_data: dict):
    """
    Allows the patient to review extracted medical information.
    Nothing is marked verified automatically.
    """

    print("\n========== CALLDOC PATIENT REVIEW ==========")

    print("\nExtracted medical information:")

    for key, value in extracted_data.items():
        print(f"\n{key.replace('_', ' ').title()}:")

        if isinstance(value, list):
            if not value:
                print("  No information extracted.")

            for item in value:
                print(f"  - {item}")

        else:
            print(f"  {value}")

    print("\n============================================")

    print("\nPlease check the extracted information carefully.")

    confirmation = input(
        "\nDo you confirm that this information is correct? (yes/no): "
    ).strip().lower()

    if confirmation == "yes":
        print("\nPatient confirmation received.")

        return {
            "verification_status": "patient_confirmed",
            "confirmed": True,
            "medical_information": extracted_data
        }

    print("\nInformation has NOT been confirmed.")

    return {
        "verification_status": "pending",
        "confirmed": False,
        "medical_information": extracted_data
    }


if __name__ == "__main__":

    sample_data = {
        "patient_name": "Demo Patient",
        "consultation_date": "21-Jan-25",
        "doctor_name": "Dr. Example",
        "hospital_name": "Demo Hospital",
        "record_type": "Lab Report",
        "medicines": [],
        "observations": [
            "Sample clinical observation"
        ],
        "test_results": [
            {
                "test_name": "Hemoglobin",
                "value": "13.6",
                "unit": "gm/dL"
            }
        ],
        "doctor_notes": None
    }

    result = review_medical_information(sample_data)

    print("\nReview result:")
    print(result)
