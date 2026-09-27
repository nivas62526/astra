import torch
import torch.nn as nn


class FeedForward(nn.Module):
    """
    Feed Forward Network used inside the ASTRA-Mini Transformer block.
    """

    def __init__(self, embedding_dim, hidden_dim):
        super().__init__()

        self.network = nn.Sequential(
            nn.Linear(
                embedding_dim,
                hidden_dim
            ),

            nn.GELU(),

            nn.Linear(
                hidden_dim,
                embedding_dim
            )
        )

    def forward(self, x):
        """
        Input:
            [batch_size, sequence_length, embedding_dim]

        Output:
            [batch_size, sequence_length, embedding_dim]
        """

        return self.network(x)


if __name__ == "__main__":

    batch_size = 1
    sequence_length = 8
    embedding_dim = 64
    hidden_dim = 256

    x = torch.randn(
        batch_size,
        sequence_length,
        embedding_dim
    )

    feed_forward = FeedForward(
        embedding_dim=embedding_dim,
        hidden_dim=hidden_dim
    )

    output = feed_forward(x)

    print("Input shape:")
    print(x.shape)

    print("\nHidden dimension:")
    print(hidden_dim)

    print("\nOutput shape:")
    print(output.shape)