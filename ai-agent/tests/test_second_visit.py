
from hindsight_client import Hindsight
from config import HINDSIGHT_API_URL, HINDSIGHT_API_KEY


def store_second_visit():

    client = Hindsight(
        base_url=HINDSIGHT_API_URL,
        api_key=HINDSIGHT_API_KEY
    )

    bank_id = "patient_demo001"

    visit_information = """
    Patient: Rahul Sharma
    Visit date: 17 December 2026
    Doctor: Dr. Meera
    Hospital: City Care Hospital

    Recorded observations:
    Blood pressure: 135/85 mmHg
    Blood sugar: 142 mg/dL

    This is the patient's second synthetic demonstration visit.
    These values are historical demonstration data.
    """

    try:
        print("Storing second medical visit...")

        result = client.retain(
            bank_id=bank_id,
            content=visit_information,
            timestamp="2026-12-17T10:00:00+05:30",
            context="Second synthetic medical visit for CallDoc demo",
            document_id="demo_visit_002",
            metadata={
                "patient_id": "demo001",
                "record_type": "consultation",
                "verification_status": "verified",
                "synthetic_demo": "true"
            },
            tags=["medical_visit", "synthetic_demo"]
        )

        print("\nSecond visit submitted successfully!")
        print(result)

    except Exception as error:
        print("\nError storing second visit:")
        print(type(error).__name__, str(error))

    finally:
        client.close()


if __name__ == "__main__":
    store_second_visit()
