import torch
import torch.nn as nn
from torch.utils.data import DataLoader

import sys
from pathlib import Path

# Allow importing ASTRA-Mini model components
PROJECT_ROOT = Path(__file__).resolve().parents[4]

sys.path.append(
    str(
        PROJECT_ROOT
        / "ai"
        / "llm"
        / "astra_mini"
        / "model"
    )
)

sys.path.append(
    str(
        PROJECT_ROOT
        / "ai"
        / "llm"
        / "astra_mini"
        / "data"
    )
)

from astra_mini import AstraMini
from training_data import LanguageModelDataset


# --------------------------------------------------
# Configuration
# --------------------------------------------------

VOCAB_SIZE = 22

EMBEDDING_DIM = 64
MAX_SEQUENCE_LENGTH = 512

NUM_HEADS = 4
FEED_FORWARD_DIM = 256
NUM_LAYERS = 4

LEARNING_RATE = 0.001

EPOCHS = 100

BATCH_SIZE = 2


# --------------------------------------------------
# Training data
# --------------------------------------------------

token_sequences = [
    [2, 4, 12, 15, 16, 17, 11, 3],
    [2, 4, 12, 15, 16, 3],
    [2, 4, 12, 18, 19, 11, 3],
]


dataset = LanguageModelDataset(
    token_sequences=token_sequences,
    sequence_length=6
)


dataloader = DataLoader(
    dataset,
    batch_size=BATCH_SIZE,
    shuffle=True
)


# --------------------------------------------------
# Device
# --------------------------------------------------

device = torch.device("cpu")

print("Device:")
print(device)


# --------------------------------------------------
# Create ASTRA-Mini
# --------------------------------------------------

model = AstraMini(
    vocab_size=VOCAB_SIZE,
    embedding_dim=EMBEDDING_DIM,
    max_sequence_length=MAX_SEQUENCE_LENGTH,
    num_heads=NUM_HEADS,
    feed_forward_dim=FEED_FORWARD_DIM,
    num_layers=NUM_LAYERS
)

model.to(device)


# --------------------------------------------------
# Loss function
# --------------------------------------------------

loss_function = nn.CrossEntropyLoss()


# --------------------------------------------------
# Optimizer
# --------------------------------------------------

optimizer = torch.optim.AdamW(
    model.parameters(),
    lr=LEARNING_RATE
)


# --------------------------------------------------
# Training
# --------------------------------------------------

print("\nStarting training...\n")

for epoch in range(EPOCHS):

    model.train()

    total_loss = 0.0

    for input_ids, target_ids in dataloader:

        input_ids = input_ids.to(device)
        target_ids = target_ids.to(device)

        # ------------------------------------------
        # Clear previous gradients
        # ------------------------------------------

        optimizer.zero_grad()

        # ------------------------------------------
        # Forward pass
        # ------------------------------------------

        logits = model(input_ids)

        # ------------------------------------------
        # Reshape for CrossEntropyLoss
        #
        # logits:
        # [batch, sequence, vocab]
        #
        # becomes:
        # [batch * sequence, vocab]
        # ------------------------------------------

        logits = logits.reshape(
            -1,
            VOCAB_SIZE
        )

        # ------------------------------------------
        # Targets:
        #
        # [batch, sequence]
        #
        # becomes:
        # [batch * sequence]
        # ------------------------------------------

        target_ids = target_ids.reshape(-1)

        # ------------------------------------------
        # Calculate loss
        # ------------------------------------------

        loss = loss_function(
            logits,
            target_ids
        )

        # ------------------------------------------
        # Backpropagation
        # ------------------------------------------

        loss.backward()

        # ------------------------------------------
        # Update model weights
        # ------------------------------------------

        optimizer.step()

        total_loss += loss.item()

    average_loss = total_loss / len(dataloader)

    if (
        epoch == 0
        or (epoch + 1) % 10 == 0
    ):
        print(
            f"Epoch {epoch + 1:03d}/{EPOCHS} "
            f"| Loss: {average_loss:.4f}"
        )


print("\nTraining complete.")