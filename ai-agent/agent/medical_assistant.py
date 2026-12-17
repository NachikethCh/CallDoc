
from groq import Groq
from hindsight_client import Hindsight

from config import (
    GROQ_API_KEY,
    GROQ_MODEL,
    HINDSIGHT_API_URL,
    HINDSIGHT_API_KEY
)


def answer_doctor_question(patient_id: str, question: str):
    """
    Answer a doctor's question using the patient's
    historical information retrieved from Hindsight.

    Demonstration version:
    Authentication and doctor-patient permission checks
    must be added in the FastAPI backend before production use.
    """

    # Create API clients
    hindsight = Hindsight(
        base_url=HINDSIGHT_API_URL,
        api_key=HINDSIGHT_API_KEY
    )

    groq = Groq(api_key=GROQ_API_KEY)

    # Each patient has a separate Hindsight memory bank
    bank_id = f"patient_{patient_id}"

    try:
        print("\nRetrieving patient history from Hindsight...")

        # Step 1: Retrieve relevant historical information
        memory = hindsight.recall(
            bank_id=bank_id,
            query=question,
            max_tokens=2000
        )

        # Step 2: Prepare retrieved information for Groq
        if not memory.results:
            print("No relevant medical memories found.")
            return "No relevant historical information was found."

        context = "\n\n".join(
            f"Memory type: {item.type}\n"
            f"Memory ID: {item.id}\n"
            f"Information: {item.text}"
            for item in memory.results
        )

        print("Historical information retrieved.")
        print("\nGenerating answer using Groq...")

        # Step 3: Ask Groq to answer using retrieved context
        response = groq.chat.completions.create(
            model=GROQ_MODEL,
            messages=[
                {
                    "role": "system",
                    "content": """
You are CallDoc, a medical history information assistant.

Your job is to help doctors understand a patient's
previously recorded medical information.

Rules:
1. Answer using only the supplied patient memory.
2. Never invent missing medical information.
3. If information is unavailable, clearly say so.
4. Mention dates and memory IDs when available.
5. Distinguish historical records from current readings.
6. Do not diagnose diseases.
7. Do not recommend medicines or dosage changes.
8. Keep answers clear, concise and factual.
                    """
                },
                {
                    "role": "user",
                    "content": f"""
Patient ID: {patient_id}

Doctor's question:
{question}

Retrieved patient history:
{context}

Answer the doctor's question using the retrieved history.
                    """
                }
            ]
        )

        # Step 4: Return the generated answer
        answer = response.choices[0].message.content

        print("\nCALLDOC AI ANSWER:")
        print(answer)

        return answer

    except Exception as error:
        print("\nError in medical assistant:")
        print(type(error).__name__, str(error))
        return None

    finally:
        hindsight.close()


if __name__ == "__main__":

    demo_patient_id = "demo001"

    demo_question = (
        "Compare Rahul Sharma's blood pressure and blood sugar "
        "readings across all his recorded medical visits. "
        "Include the date and values for each visit. "
        "Identify whether the readings increased or decreased. "
        "Do not make any medical diagnosis."
    )

    answer_doctor_question(
        patient_id=demo_patient_id,
        question=demo_question
    )
