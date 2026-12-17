
from hindsight_client import Hindsight
from config import HINDSIGHT_API_URL, HINDSIGHT_API_KEY


def test_patient_memory():

    client = Hindsight(
        base_url=HINDSIGHT_API_URL,
        api_key=HINDSIGHT_API_KEY
    )

    bank_id = "patient_demo001"

    try:
        print("Creating patient memory bank...")

        result = client.create_bank(
            bank_id=bank_id,
            name="Rahul Sharma Medical Memory",
            mission=(
                "Store and retrieve this patient's medical history "
                "using only the information provided."
            )
        )

        print("\nSUCCESS! Patient memory bank created.")
        print(result)

    except Exception as error:
        print("\nError creating patient memory bank.")
        print(type(error).__name__)
        print(str(error))

    finally:
        client.close()


if __name__ == "__main__":
    test_patient_memory()
