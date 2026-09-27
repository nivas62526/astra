import torch
from torch.utils.data import Dataset


class LanguageModelDataset(Dataset):
    """
    Dataset for next-token prediction.

    Each sample contains:
        input_ids  -> tokens given to the model
        target_ids -> tokens the model should predict
    """

    def __init__(self, token_sequences, sequence_length):
        self.samples = []

        for tokens in token_sequences:

            # Need at least 2 tokens:
            # one for input and one for target
            if len(tokens) < 2:
                continue

            # Create input/target pairs
            for start in range(
                0,
                len(tokens) - 1,
                sequence_length
            ):

                input_tokens = tokens[
                    start:start + sequence_length
                ]

                target_tokens = tokens[
                    start + 1:start + sequence_length + 1
                ]

                # Keep only matching lengths
                if len(input_tokens) != len(target_tokens):
                    continue

                self.samples.append(
                    (
                        torch.tensor(
                            input_tokens,
                            dtype=torch.long
                        ),
                        torch.tensor(
                            target_tokens,
                            dtype=torch.long
                        )
                    )
                )

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, index):
        return self.samples[index]


if __name__ == "__main__":

    # Small test dataset
    token_sequences = [
        [2, 4, 12, 15, 16, 17, 11, 3],
        [2, 4, 12, 15, 16, 3],
        [2, 4, 12, 18, 19, 11, 3],
    ]

    sequence_length = 6

    dataset = LanguageModelDataset(
        token_sequences=token_sequences,
        sequence_length=sequence_length
    )

    print("Number of samples:")
    print(len(dataset))

    for index in range(len(dataset)):

        input_ids, target_ids = dataset[index]

        print(f"\nSample {index + 1}")

        print("Input:")
        print(input_ids)

        print("Target:")
        print(target_ids)