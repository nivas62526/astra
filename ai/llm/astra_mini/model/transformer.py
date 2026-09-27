import torch
import torch.nn as nn

from transformer_block import TransformerBlock


class Transformer(nn.Module):
    """
    Transformer backbone for ASTRA-Mini.

    Stacks multiple decoder-style Transformer blocks.
    """

    def __init__(
        self,
        embedding_dim,
        num_heads,
        feed_forward_dim,
        num_layers
    ):
        super().__init__()

        self.layers = nn.ModuleList(
            [
                TransformerBlock(
                    embedding_dim=embedding_dim,
                    num_heads=num_heads,
                    feed_forward_dim=feed_forward_dim
                )
                for _ in range(num_layers)
            ]
        )

        self.final_layer_norm = nn.LayerNorm(
            embedding_dim
        )

    def forward(self, x):
        """
        Input:
            [batch_size, sequence_length, embedding_dim]

        Output:
            [batch_size, sequence_length, embedding_dim]
        """

        for layer in self.layers:
            x = layer(x)

        x = self.final_layer_norm(x)

        return x


if __name__ == "__main__":

    batch_size = 1
    sequence_length = 8

    embedding_dim = 64
    num_heads = 4
    feed_forward_dim = 256
    num_layers = 4

    # Simulated embedding input
    x = torch.randn(
        batch_size,
        sequence_length,
        embedding_dim
    )

    # Create Transformer
    transformer = Transformer(
        embedding_dim=embedding_dim,
        num_heads=num_heads,
        feed_forward_dim=feed_forward_dim,
        num_layers=num_layers
    )

    # Forward pass
    output = transformer(x)

    print("Input shape:")
    print(x.shape)

    print("\nNumber of Transformer layers:")
    print(num_layers)

    print("\nOutput shape:")
    print(output.shape)

    print("\nTotal parameters:")

    total_parameters = sum(
        parameter.numel()
        for parameter in transformer.parameters()
    )

    print(total_parameters)