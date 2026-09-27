import torch
import torch.nn as nn


class PositionalEmbedding(nn.Module):
    """
    Learnable positional embeddings for ASTRA-Mini.

    Gives the model information about the position
    of each token in the sequence.
    """

    def __init__(self, max_sequence_length, embedding_dim):
        super().__init__()

        self.position_embedding = nn.Embedding(
            num_embeddings=max_sequence_length,
            embedding_dim=embedding_dim
        )

    def forward(self, token_embeddings):
        """
        Input:
            token_embeddings
            Shape: [batch_size, sequence_length, embedding_dim]

        Output:
            position embeddings
            Shape: [batch_size, sequence_length, embedding_dim]
        """

        batch_size, sequence_length, embedding_dim = token_embeddings.shape

        positions = torch.arange(
            sequence_length,
            device=token_embeddings.device
        )

        positions = positions.unsqueeze(0).expand(
            batch_size,
            sequence_length
        )

        return self.position_embedding(positions)


if __name__ == "__main__":

    # Configuration
    max_sequence_length = 512
    embedding_dim = 64

    # Create positional embedding layer
    positional_embedding = PositionalEmbedding(
        max_sequence_length=max_sequence_length,
        embedding_dim=embedding_dim
    )

    # Simulate token embeddings
    token_embeddings = torch.randn(
        1,
        8,
        64
    )

    # Generate positional embeddings
    position_embeddings = positional_embedding(
        token_embeddings
    )

    print("Token embedding shape:")
    print(token_embeddings.shape)

    print("\nPosition embedding shape:")
    print(position_embeddings.shape)

    print("\nPosition embeddings:")
    print(position_embeddings)