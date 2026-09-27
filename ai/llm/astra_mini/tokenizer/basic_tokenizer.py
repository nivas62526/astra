import re
from collections import Counter


class BasicTokenizer:
    """
    Simple word-level tokenizer for ASTRA-Mini development.

    Pipeline:
        text -> tokens -> token IDs
        token IDs -> tokens -> text
    """

    def __init__(self, min_frequency=1):
        self.min_frequency = min_frequency

        self.token_to_id = {}
        self.id_to_token = {}

        # Special tokens
        self.special_tokens = [
            "<PAD>",
            "<UNK>",
            "<BOS>",
            "<EOS>",
        ]

    def tokenize(self, text):
        """
        Convert text into a list of tokens.
        """

        text = text.lower()

        # Keep words, numbers and punctuation separately.
        tokens = re.findall(r"\w+|[^\w\s]", text)

        return tokens

    def build_vocabulary(self, texts):
        """
        Build vocabulary from training text.
        """

        counter = Counter()

        for text in texts:
            tokens = self.tokenize(text)
            counter.update(tokens)

        # Add special tokens first.
        for token in self.special_tokens:
            token_id = len(self.token_to_id)

            self.token_to_id[token] = token_id
            self.id_to_token[token_id] = token

        # Add normal vocabulary.
        for token, frequency in counter.items():

            if frequency >= self.min_frequency:

                if token not in self.token_to_id:

                    token_id = len(self.token_to_id)

                    self.token_to_id[token] = token_id
                    self.id_to_token[token_id] = token

    def encode(self, text, add_special_tokens=True):
        """
        Convert text into token IDs.
        """

        tokens = self.tokenize(text)

        ids = []

        if add_special_tokens:
            ids.append(self.token_to_id["<BOS>"])

        for token in tokens:

            token_id = self.token_to_id.get(
                token,
                self.token_to_id["<UNK>"]
            )

            ids.append(token_id)

        if add_special_tokens:
            ids.append(self.token_to_id["<EOS>"])

        return ids

    def decode(self, ids):
        """
        Convert token IDs back into text.
        """

        tokens = []

        for token_id in ids:

            token = self.id_to_token.get(
                token_id,
                "<UNK>"
            )

            if token not in ["<PAD>", "<BOS>", "<EOS>"]:
                tokens.append(token)

        text = " ".join(tokens)

        # Clean spacing before punctuation.
        text = re.sub(r"\s+([,.!?;:])", r"\1", text)

        return text

    @property
    def vocab_size(self):
        return len(self.token_to_id)


if __name__ == "__main__":

    training_texts = [
        "ASTRA is an intelligent personal AI system.",
        "ASTRA can understand conversations.",
        "ASTRA can analyze market data.",
        "Artificial intelligence can process information.",
    ]

    tokenizer = BasicTokenizer()

    tokenizer.build_vocabulary(training_texts)

    print("Vocabulary size:", tokenizer.vocab_size)

    text = "ASTRA can analyze market data."

    tokens = tokenizer.tokenize(text)
    ids = tokenizer.encode(text)
    decoded = tokenizer.decode(ids)

    print("\nOriginal:")
    print(text)

    print("\nTokens:")
    print(tokens)

    print("\nToken IDs:")
    print(ids)

    print("\nDecoded:")
    print(decoded)