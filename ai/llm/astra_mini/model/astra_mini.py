import torch
import torch.nn as nn

from token_embedding import TokenEmbedding
from positional_embedding import PositionalEmbedding
from transformer import Transformer
from lm_head import LMHead


class AstraMini(nn.Module):
    """
    Complete ASTRA-Mini language model.

    Pipeline:

        Token IDs
            ↓
        Token Embedding
            +
        Positional Embedding
            ↓
        Transformer
            ↓
        LM Head
            ↓
        Logits
    """

    def __init__(
        self,
        vocab_size,
        embedding_dim,
        max_sequence_length,
        num_heads,
        feed_forward_dim,
        num_layers
    ):
        super().__init__()

        # -----------------------------------------
        # 1. Token Embedding
        # -----------------------------------------

        self.token_embedding = TokenEmbedding(
            vocab_size=vocab_size,
            embedding_dim=embedding_dim
        )

        # -----------------------------------------
        # 2. Positional Embedding
        # -----------------------------------------

        self.position_embedding = PositionalEmbedding(
            max_sequence_length=max_sequence_length,
            embedding_dim=embedding_dim
        )

        # -----------------------------------------
        # 3. Transformer Backbone
        # -----------------------------------------

        self.transformer = Transformer(
            embedding_dim=embedding_dim,
            num_heads=num_heads,
            feed_forward_dim=feed_forward_dim,
            num_layers=num_layers
        )

        # -----------------------------------------
        # 4. Language Model Head
        # -----------------------------------------

        self.lm_head = LMHead(
            embedding_dim=embedding_dim,
            vocab_size=vocab_size
        )

    def forward(self, token_ids):
        """
        Input:
            token_ids:
            [batch_size, sequence_length]

        Output:
            logits:
            [batch_size, sequence_length, vocab_size]
        """

        # Token embeddings
        token_embeddings = self.token_embedding(
            token_ids
        )

        # Positional embeddings
        position_embeddings = self.position_embedding(
            token_embeddings
        )

        # Combine token + position information
        x = token_embeddings + position_embeddings

        # Transformer
        x = self.transformer(x)

        # Language Model Head
        logits = self.lm_head(x)

        return logits


if __name__ == "__main__":

    # -----------------------------------------
    # ASTRA-Mini configuration
    # -----------------------------------------

    vocab_size = 22
    embedding_dim = 64
    max_sequence_length = 512

    num_heads = 4
    feed_forward_dim = 256
    num_layers = 4

    # -----------------------------------------
    # Create model
    # -----------------------------------------

    model = AstraMini(
        vocab_size=vocab_size,
        embedding_dim=embedding_dim,
        max_sequence_length=max_sequence_length,
        num_heads=num_heads,
        feed_forward_dim=feed_forward_dim,
        num_layers=num_layers
    )

    # -----------------------------------------
    # Example token IDs
    # -----------------------------------------

    token_ids = torch.tensor(
        [
            [2, 4, 12, 15, 16, 17, 11, 3]
        ],
        dtype=torch.long
    )

    # -----------------------------------------
    # Forward pass
    # -----------------------------------------

    logits = model(token_ids)

    # -----------------------------------------
    # Results
    # -----------------------------------------

    print("Input token IDs:")
    print(token_ids)

    print("\nInput shape:")
    print(token_ids.shape)

    print("\nLogits shape:")
    print(logits.shape)

    # -----------------------------------------
    # Parameter count
    # -----------------------------------------

    total_parameters = sum(
        parameter.numel()
        for parameter in model.parameters()
    )

    print("\nTotal ASTRA-Mini parameters:")
    print(total_parameters)

    # -----------------------------------------
    # Predicted next tokens
    # -----------------------------------------

    predicted_tokens = torch.argmax(
        logits,
        dim=-1
    )

    print("\nPredicted token IDs:")
    print(predicted_tokens)