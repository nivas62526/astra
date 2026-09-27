import torch
import torch.nn as nn
import torch.nn.functional as F


class LMHead(nn.Module):
    """
    Language Model Head for ASTRA-Mini.

    Converts Transformer hidden representations
    into logits over the vocabulary.
    """

    def __init__(self, embedding_dim, vocab_size):
        super().__init__()

        self.output_projection = nn.Linear(
            embedding_dim,
            vocab_size
        )

    def forward(self, x):
        """
        Input:
            [batch_size, sequence_length, embedding_dim]

        Output:
            [batch_size, sequence_length, vocab_size]
        """

        logits = self.output_projection(x)

        return logits


if __name__ == "__main__":

    batch_size = 1
    sequence_length = 8

    embedding_dim = 64
    vocab_size = 22

    # Simulated Transformer output
    x = torch.randn(
        batch_size,
        sequence_length,
        embedding_dim
    )

    # Create LM Head
    lm_head = LMHead(
        embedding_dim=embedding_dim,
        vocab_size=vocab_size
    )

    # Forward pass
    logits = lm_head(x)

    print("Transformer output shape:")
    print(x.shape)

    print("\nVocabulary size:")
    print(vocab_size)

    print("\nLogits shape:")
    print(logits.shape)

    # Convert logits into probabilities
    probabilities = F.softmax(
        logits,
        dim=-1
    )

    print("\nProbability shape:")
    print(probabilities.shape)

    # Find most likely token at each position
    predicted_tokens = torch.argmax(
        probabilities,
        dim=-1
    )

    print("\nPredicted token IDs:")
    print(predicted_tokens)