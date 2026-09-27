import torch
import torch.nn as nn

from multi_head_attention import MultiHeadSelfAttention
from feed_forward import FeedForward


class TransformerBlock(nn.Module):
    """
    One decoder-style Transformer block for ASTRA-Mini.
    """

    def __init__(
        self,
        embedding_dim,
        num_heads,
        feed_forward_dim
    ):
        super().__init__()

        # Multi-head causal self-attention
        self.attention = MultiHeadSelfAttention(
            embedding_dim=embedding_dim,
            num_heads=num_heads
        )

        # Feed Forward Network
        self.feed_forward = FeedForward(
            embedding_dim=embedding_dim,
            hidden_dim=feed_forward_dim
        )

        # Layer normalization
        self.layer_norm_1 = nn.LayerNorm(
            embedding_dim
        )

        self.layer_norm_2 = nn.LayerNorm(
            embedding_dim
        )

    def forward(self, x):
        """
        Input:
            [batch_size, sequence_length, embedding_dim]

        Output:
            [batch_size, sequence_length, embedding_dim]
        """

        # -----------------------------------
        # 1. Multi-Head Self-Attention
        # -----------------------------------

        attention_output = self.attention(x)

        # Residual connection + LayerNorm
        x = self.layer_norm_1(
            x + attention_output
        )

        # -----------------------------------
        # 2. Feed Forward Network
        # -----------------------------------

        feed_forward_output = self.feed_forward(x)

        # Residual connection + LayerNorm
        x = self.layer_norm_2(
            x + feed_forward_output
        )

        return x


if __name__ == "__main__":

    batch_size = 1
    sequence_length = 8
    embedding_dim = 64
    num_heads = 4
    feed_forward_dim = 256

    # Simulated embeddings
    x = torch.randn(
        batch_size,
        sequence_length,
        embedding_dim
    )

    # Create Transformer block
    transformer_block = TransformerBlock(
        embedding_dim=embedding_dim,
        num_heads=num_heads,
        feed_forward_dim=feed_forward_dim
    )

    # Forward pass
    output = transformer_block(x)

    print("Input shape:")
    print(x.shape)

    print("\nOutput shape:")
    print(output.shape)

    print("\nNumber of parameters:")

    total_parameters = sum(
        parameter.numel()
        for parameter in transformer_block.parameters()
    )

    print(total_parameters)