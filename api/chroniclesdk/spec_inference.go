package chroniclesdk

import "github.com/google/uuid"

// SpecInferenceTrigger identifies a dataset-backed successful-cast trigger.
// It is not a talent build; actual talent-node ownership takes precedence.
type SpecInferenceTrigger struct {
	ClassID     int32  `json:"class_id"`
	ClassName   string `json:"class_name"`
	Spec        string `json:"spec"`
	SpellID     int32  `json:"spell_id"`
	TalentName  string `json:"talent_name"`
	IconTexture string `json:"icon_texture,omitempty"`
}

type SpecInferenceTriggersResponse struct {
	DatasetID uuid.UUID              `json:"dataset_id"`
	Triggers  []SpecInferenceTrigger `json:"triggers"`
}
