package rpc

import (
	"context"

	instancev1 "github.com/holos-os/holos/backend/gen/holos/instance/v1"
	"github.com/holos-os/holos/backend/gen/holos/instance/v1/instancev1connect"
	"github.com/holos-os/holos/backend/internal/domain/instance"
)

type InstanceHandler struct{ instance *instance.Service }

var _ instancev1connect.InstanceServiceHandler = (*InstanceHandler)(nil)

func NewInstanceHandler(service *instance.Service) *InstanceHandler {
	return &InstanceHandler{instance: service}
}

func (h *InstanceHandler) UpdateInstanceSettings(ctx context.Context, req *instancev1.UpdateInstanceSettingsRequest) (*instancev1.UpdateInstanceSettingsResponse, error) {
	settings, err := h.instance.UpdateSettings(ctx, instance.Changes{AccentColor: req.AccentColor})
	if err != nil {
		return nil, err
	}
	return &instancev1.UpdateInstanceSettingsResponse{Settings: protoInstanceSettings(settings)}, nil
}

func protoInstanceSettings(s instance.Settings) *instancev1.InstanceSettings {
	return &instancev1.InstanceSettings{AccentColor: s.AccentColor}
}
