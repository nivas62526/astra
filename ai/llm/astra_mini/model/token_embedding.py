import torch
import torch.nn as nn


class TokenEmbedding(nn.Module):
    """
    Converts token IDs into dense vector representations.

    Input:
        Token IDs

    Output:
        Embedding vectors
    """

    def __init__(self, vocab_size, embedding_dim):
        super().__init__()

        self.embedding = nn.Embedding(
            num_embeddings=vocab_size,
            embedding_dim=embedding_dim
        )

    def forward(self, token_ids):
        return self.embedding(token_ids)


if __name__ == "__main__":

    # Example vocabulary
    vocab_size = 22

    # Size of each token vector
    embedding_dim = 64

    # Create embedding layer
    embedding_layer = TokenEmbedding(
        vocab_size=vocab_size,
        embedding_dim=embedding_dim
    )

    # Example token IDs from our tokenizer
    token_ids = torch.tensor([
        [2, 4, 12, 15, 16, 17, 11, 3]
    ])

    # Convert IDs → vectors
    embeddings = embedding_layer(token_ids)

    print("Token IDs:")
    print(token_ids)

    print("\nEmbedding shape:")
    print(embeddings.shape)

    print("\nEmbedding:")
    print(embeddings)