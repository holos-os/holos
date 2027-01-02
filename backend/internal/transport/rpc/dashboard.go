package rpc

import (
	"context"
	"time"

	dashboardv1 "github.com/holos-os/holos/backend/gen/holos/dashboard/v1"
	"github.com/holos-os/holos/backend/gen/holos/dashboard/v1/dashboardv1connect"
	"github.com/holos-os/holos/backend/internal/domain/dashboard"
)

type DashboardHandler struct{ dashboard *dashboard.Service }

var _ dashboardv1connect.DashboardServiceHandler = (*DashboardHandler)(nil)

func NewDashboardHandler(service *dashboard.Service) *DashboardHandler {
	return &DashboardHandler{dashboard: service}
}

// GetDashboard returns no events, because there is no calendar to hold any yet.
func (h *DashboardHandler) GetDashboard(ctx context.Context, _ *dashboardv1.GetDashboardRequest) (*dashboardv1.GetDashboardResponse, error) {
	principal, _ := principalFrom(ctx)
	d, err := h.dashboard.Get(ctx, principal.UserID)
	if err != nil {
		return nil, err
	}
	return &dashboardv1.GetDashboardResponse{Today: d.Today.Format(time.DateOnly)}, nil
}
