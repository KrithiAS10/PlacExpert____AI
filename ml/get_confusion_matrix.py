"""
ml/get_confusion_matrix.py
===========================
Generates and displays the Confusion Matrix and Classification Report
for the trained models in PlacExpert-AI.
"""

import os
import joblib
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns
from sklearn.metrics import confusion_matrix, classification_report
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import RandomForestClassifier

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATASET_PATH = os.path.join(BASE_DIR, "datasets", "student_dataset.csv")
MODEL_PATH = os.path.join(BASE_DIR, "models", "readiness_model.pkl")

def get_confusion_matrices():
    print("=" * 65)
    print("      PLACEXPERT-AI : MODEL EVALUATION & CONFUSION MATRIX")
    print("=" * 65)

    if not os.path.exists(DATASET_PATH):
        print(f"Error: Dataset not found at {DATASET_PATH}")
        return

    # 1. Load and prepare dataset
    df = pd.read_csv(DATASET_PATH)
    DOMAIN_MAP = {
        "Mobile Development": "Mobile App Development",
        "Computer Networks": "CN",
        "Operating Systems": "OS",
    }
    df["Domain_Interest"] = df["Domain_Interest"].replace(DOMAIN_MAP)
    df["Core_CS_Strength"] = df["Core_CS_Strength"].replace(DOMAIN_MAP)
    df.fillna({"Projects": "None", "Core_CS_Strength": "None", "Hackathons": "None"}, inplace=True)

    # 2. Load trained artifact if available
    artifact = None
    if os.path.exists(MODEL_PATH):
        try:
            artifact = joblib.load(MODEL_PATH)
        except Exception as e:
            print(f"[Warning] Could not load {MODEL_PATH}: {e}")

    if artifact:
        features = artifact["features"]
        ordinal_cols = artifact["ordinal_cols"]
        ordinal_encoder = artifact["ordinal_encoder"]
        nominal_cols = artifact["nominal_cols"]
        label_encoders = artifact["label_encoders"]
        target_encoder = artifact["target_encoder"]
        xgb_model = artifact["model"]

        X = df[features].copy()
        y = df["Readiness_Level"].copy()

        X[ordinal_cols] = ordinal_encoder.transform(X[ordinal_cols])
        for col in nominal_cols:
            X[col] = label_encoders[col].transform(X[col].astype(str))
        y_encoded = target_encoder.transform(y)
        classes = list(target_encoder.classes_)
    else:
        from sklearn.preprocessing import OrdinalEncoder, LabelEncoder
        features = [
            "Academic_Year", "Domain_Interest", "Target_Company", "DSA_Count",
            "Projects", "Core_CS_Strength", "Coding_Platform", "Aptitude",
            "Communication", "Mock_Interview_Experience", "Coding_Confidence"
        ]
        X = df[features].copy()
        y = df["Readiness_Level"].copy()

        ORDINAL_MAPPINGS = {
            "Academic_Year": ["2nd Year", "3rd Year", "4th Year", "Graduate"],
            "DSA_Count": ["0-20", "20-100", "100-300", "300+"],
            "Projects": ["None", "1", "2-3", "4+"],
            "Aptitude": ["Poor", "Average", "Good", "Excellent"],
            "Communication": ["Very Nervous", "Nervous", "Need Practice", "Fairly Confident", "Very Confident"],
            "Mock_Interview_Experience": ["Never", "Once", "2-5 Times", "Frequently"],
            "Coding_Confidence": ["Low", "Medium", "High", "Excellent"],
        }
        ordinal_cols = list(ORDINAL_MAPPINGS.keys())
        ordinal_encoder = OrdinalEncoder(categories=[ORDINAL_MAPPINGS[c] for c in ordinal_cols], unknown_value=-1)
        X[ordinal_cols] = ordinal_encoder.fit_transform(X[ordinal_cols])

        for col in ["Domain_Interest", "Target_Company", "Core_CS_Strength", "Coding_Platform"]:
            le = LabelEncoder()
            X[col] = le.fit_transform(X[col].astype(str))

        target_encoder = LabelEncoder()
        y_encoded = target_encoder.fit_transform(y)
        classes = list(target_encoder.classes_)
        xgb_model = None

    # Train/Test Split (80/20)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y_encoded, test_size=0.2, random_state=42, stratify=y_encoded
    )

    models = {}
    if xgb_model:
        models["XGBoost (Production Model)"] = (xgb_model, xgb_model.predict(X_test))

    # Also evaluate Decision Tree & Random Forest for baseline comparison
    dt = DecisionTreeClassifier(random_state=42)
    dt.fit(X_train, y_train)
    models["Decision Tree"] = (dt, dt.predict(X_test))

    rf = RandomForestClassifier(n_estimators=100, random_state=42)
    rf.fit(X_train, y_train)
    models["Random Forest"] = (rf, rf.predict(X_test))

    fig, axes = plt.subplots(1, len(models), figsize=(6 * len(models), 5))
    if len(models) == 1:
        axes = [axes]

    for idx, (m_name, (m_obj, y_pred)) in enumerate(models.items()):
        cm = confusion_matrix(y_test, y_pred)
        
        print(f"\n>>> {m_name.upper()} CONFUSION MATRIX")
        print(f"Target Classes: {classes}")
        print("-" * 50)
        
        # Pretty print matrix table
        header = f"{'Actual \\ Predicted':<22}" + "".join([f"{c:>15}" for c in classes])
        print(header)
        print("-" * len(header))
        for row_i, class_name in enumerate(classes):
            row_str = f"{class_name:<22}" + "".join([f"{cm[row_i][col_j]:>15}" for col_j in range(len(classes))])
            print(row_str)
        print("-" * 50)

        print(f"\nClassification Report for {m_name}:")
        print(classification_report(y_test, y_pred, target_names=classes, digits=4))

        # Heatmap plot
        sns.heatmap(
            cm,
            annot=True,
            fmt="d",
            cmap="Blues",
            xticklabels=classes,
            yticklabels=classes,
            ax=axes[idx],
            cbar=False,
            annot_kws={"size": 14, "weight": "bold"}
        )
        axes[idx].set_title(f"{m_name}\nConfusion Matrix", fontsize=12, fontweight="bold")
        axes[idx].set_xlabel("Predicted Label", fontsize=10)
        axes[idx].set_ylabel("True / Actual Label", fontsize=10)

    plt.tight_layout()
    output_img = os.path.join(BASE_DIR, "confusion_matrix.png")
    plt.savefig(output_img, dpi=300)
    plt.close()
    print(f"\n[SUCCESS] Visual Heatmap saved to: {output_img}\n")

if __name__ == "__main__":
    get_confusion_matrices()

