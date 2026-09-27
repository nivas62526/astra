import math

import torch
import torch.nn as nn
import torch.nn.functional as F


class SelfAttention(nn.Module):
    """
    Single-head causal self-attention.

    This is the core attention mechanism used
    inside ASTRA-Mini.
    """

    def __init__(self, embedding_dim):
        super().__init__()

        self.embedding_dim = embedding_dim

        # Query projection
        self.query = nn.Linear(
            embedding_dim,
            embedding_dim,
            bias=False
        )

        # Key projection
        self.key = nn.Linear(
            embedding_dim,
            embedding_dim,
            bias=False
        )

        # Value projection
        self.value = nn.Linear(
            embedding_dim,
            embedding_dim,
            bias=False
        )

    def forward(self, x):
        """
        Input:
            x
            Shape: [batch_size, sequence_length, embedding_dim]

        Output:
            attention output
            Shape: [batch_size, sequence_length, embedding_dim]
        """

        # -----------------------------------------
        # 1. Create Query, Key and Value
        # -----------------------------------------

        Q = self.query(x)
        K = self.key(x)
        V = self.value(x)

        # -----------------------------------------
        # 2. Calculate attention scores
        # -----------------------------------------

        scores = torch.matmul(
            Q,
            K.transpose(-2, -1)
        )

        # -----------------------------------------
        # 3. Scale attention scores
        # -----------------------------------------

        scores = scores / math.sqrt(self.embedding_dim)

        # -----------------------------------------
        # 4. Causal mask
        #
        # Token can only look at itself
        # and previous tokens.
        # -----------------------------------------

        sequence_length = x.size(1)

        causal_mask = torch.tril(
            torch.ones(
                sequence_length,
                sequence_length,
                device=x.device
            )
        )

        scores = scores.masked_fill(
            causal_mask == 0,
            float("-inf")
        )

        # -----------------------------------------
        # 5. Convert scores into probabilities
        # -----------------------------------------

        attention_weights = F.softmax(
            scores,
            dim=-1
        )

        # -----------------------------------------
        # 6. Weighted combination of values
        # -----------------------------------------

        output = torch.matmul(
            attention_weights,
            V
        )

        return output


if __name__ == "__main__":

    # Configuration
    batch_size = 1
    sequence_length = 8
    embedding_dim = 64

    # Simulated input representation
    x = torch.randn(
        batch_size,
        sequence_length,
        embedding_dim
    )

    # Create attention layer
    attention = SelfAttention(
        embedding_dim=embedding_dim
    )

    # Run self-attention
    output = attention(x)

    print("Input shape:")
    print(x.shape)

    print("\nOutput shape:")
    print(output.shape)

    print("\nAttention output:")
    print(output)