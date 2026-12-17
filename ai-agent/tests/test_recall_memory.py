
from hindsight_client import Hindsight
from config import HINDSIGHT_API_URL, HINDSIGHT_API_KEY


def recall_patient_memory():

    client = Hindsight(
        base_url=HINDSIGHT_API_URL,
        api_key=HINDSIGHT_API_KEY
    )

    bank_id = "patient_demo001"

    try:
        print("Searching Rahul's medical memory...\n")

        result = client.recall(
            bank_id=bank_id,
            query=(
                "Summarize Rahul Sharma's previous medical visit. "
                "What were his recorded blood pressure and blood sugar "
                "values, which medicine was recorded, and which hospital "
                "did he visit?"
            ),
            max_tokens=1500
        )

        print("RECALLED MEDICAL INFORMATION:")
        print(result)

    except Exception as error:
        print("\nError retrieving memory.")
        print(type(error).__name__)
        print(str(error))

    finally:
        client.close()


if __name__ == "__main__":
    recall_patient_memory()
