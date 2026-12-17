
from hindsight_client import Hindsight
from config import HINDSIGHT_API_URL, HINDSIGHT_API_KEY


def store_patient_visit():

    client = Hindsight(
        base_url=HINDSIGHT_API_URL,
        api_key=HINDSIGHT_API_KEY
    )

    bank_id = "patient_demo001"

    visit_information = """
    Patient: Rahul Sharma
    Visit date: 10 December 2026
    Doctor: Dr. Meera
    Hospital: City Care Hospital

    Recorded observations:
    Blood pressure: 140/90 mmHg
    Blood sugar: 150 mg/dL

    Medication recorded in the visit:
    Metformin 500 mg
    Frequency: Twice daily
    Duration: 30 days

    This is synthetic demonstration data.
    """

    try:
        print("Storing first medical visit...")

        result = client.retain(
            bank_id=bank_id,
            content=visit_information,
            context="First synthetic medical visit for CallDoc demo",
            metadata={
                "patient_id": "demo001",
                "record_type": "consultation",
                "verification_status": "verified"
            },
            tags=["medical_visit", "synthetic_demo"]
        )

        print("\nSUCCESS! Medical visit submitted to Hindsight.")
        print(result)

    except Exception as error:
        print("\nError storing medical visit.")
        print(type(error).__name__)
        print(str(error))

    finally:
        client.close()


if __name__ == "__main__":
    store_patient_visit()
