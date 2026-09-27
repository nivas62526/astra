import math

import torch
import torch.nn as nn
import torch.nn.functional as F


class MultiHeadSelfAttention(nn.Module):
    """
    Multi-head causal self-attention for ASTRA-Mini.
    """

    def __init__(self, embedding_dim, num_heads):
        super().__init__()

        if embedding_dim % num_heads != 0:
            raise ValueError(
                "embedding_dim must be divisible by num_heads"
            )

        self.embedding_dim = embedding_dim
        self.num_heads = num_heads
        self.head_dim = embedding_dim // num_heads

        # Combined projection for Query, Key and Value
        self.qkv = nn.Linear(
            embedding_dim,
            embedding_dim * 3,
            bias=False
        )

        # Output projection
        self.output_projection = nn.Linear(
            embedding_dim,
            embedding_dim
        )

    def forward(self, x):
        """
        Input:
            [batch_size, sequence_length, embedding_dim]

        Output:
            [batch_size, sequence_length, embedding_dim]
        """

        batch_size, sequence_length, _ = x.shape

        # -----------------------------------------
        # 1. Generate Q, K and V
        # -----------------------------------------

        qkv = self.qkv(x)

        Q, K, V = torch.chunk(
            qkv,
            chunks=3,
            dim=-1
        )

        # -----------------------------------------
        # 2. Split into multiple heads
        # -----------------------------------------

        Q = Q.view(
            batch_size,
            sequence_length,
            self.num_heads,
            self.head_dim
        ).transpose(1, 2)

        K = K.view(
            batch_size,
            sequence_length,
            self.num_heads,
            self.head_dim
        ).transpose(1, 2)

        V = V.view(
            batch_size,
            sequence_length,
            self.num_heads,
            self.head_dim
        ).transpose(1, 2)

        # Shapes:
        #
        # [batch, heads, sequence, head_dim]

        # -----------------------------------------
        # 3. Attention scores
        # -----------------------------------------

        scores = torch.matmul(
            Q,
            K.transpose(-2, -1)
        )

        scores = scores / math.sqrt(self.head_dim)

        # -----------------------------------------
        # 4. Causal mask
        # -----------------------------------------

        causal_mask = torch.tril(
            torch.ones(
                sequence_length,
                sequence_length,
                device=x.device,
                dtype=torch.bool
            )
        )

        scores = scores.masked_fill(
            ~causal_mask,
            float("-inf")
        )

        # -----------------------------------------
        # 5. Softmax
        # -----------------------------------------

        attention_weights = F.softmax(
            scores,
            dim=-1
        )

        # -----------------------------------------
        # 6. Weighted values
        # -----------------------------------------

        context = torch.matmul(
            attention_weights,
            V
        )

        # -----------------------------------------
        # 7. Combine heads
        # -----------------------------------------

        context = context.transpose(
            1,
            2
        ).contiguous()

        context = context.view(
            batch_size,
            sequence_length,
            self.embedding_dim
        )

        # -----------------------------------------
        # 8. Final projection
        # -----------------------------------------

        output = self.output_projection(
            context
        )

        return output


if __name__ == "__main__":

    batch_size = 1
    sequence_length = 8
    embedding_dim = 64
    num_heads = 4

    x = torch.randn(
        batch_size,
        sequence_length,
        embedding_dim
    )

    attention = MultiHeadSelfAttention(
        embedding_dim=embedding_dim,
        num_heads=num_heads
    )

    output = attention(x)

    print("Input shape:")
    print(x.shape)

    print("\nNumber of heads:")
    print(num_heads)

    print("\nHead dimension:")
    print(attention.head_dim)

    print("\nOutput shape:")
    print(output.shape)