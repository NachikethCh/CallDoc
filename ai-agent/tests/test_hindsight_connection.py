
from hindsight_client import Hindsight
from config import HINDSIGHT_API_URL, HINDSIGHT_API_KEY


def test_connection():
    client = Hindsight(
        base_url=HINDSIGHT_API_URL,
        api_key=HINDSIGHT_API_KEY
    )

    try:
        print("Connecting to Hindsight...")

        version = client.get_version()

        print("\nSUCCESS! Connected to Hindsight.")
        print("Server version:", version)

    except Exception as error:
        print("\nHindsight connection failed.")
        print("Error type:", type(error).__name__)
        print("Error details:", str(error))

    finally:
        client.close()


if __name__ == "__main__":
    test_connection()
