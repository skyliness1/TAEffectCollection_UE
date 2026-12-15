//CopyRight Thallium Acid & KuroGames. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "Engine/AssetUserData.h"
#include "WuWaMaterialSettings.generated.h"

class UMaterialInterface;

UENUM(BlueprintType)
enum class EWuWaSurfacePart : uint8
{
	Face  UMETA(DisplayName = "脸部"),
	Down  UMETA(DisplayName = "下身"),
	Up    UMETA(DisplayName = "上身"),
	Eye   UMETA(DisplayName = "眼睛"),
	Bangs UMETA(DisplayName = "刘海"),
	Hair  UMETA(DisplayName = "头发"),
	Star  UMETA(DisplayName = "声痕")
};

UCLASS(BlueprintType, EditInlineNew, DefaultToInstanced, meta=(DisplayName = "WuWa Material Render Settings"))
class WUWARENDERCORE_API UWuWaMaterialSettings : public UAssetUserData
{
	GENERATED_BODY()

public:
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Rendering", meta = (DisplayName = "材质部位"))
	EWuWaSurfacePart SurfacePart = EWuWaSurfacePart::Up;
	
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Rendering", meta = (DisplayName = "启用描边"))
	bool bOutline = false;
	
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Rendering", meta = (DisplayName = "模板(Stencil)材质"))
	TObjectPtr<UMaterialInterface> StencilMaterial;
	
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Rendering", meta = (DisplayName = "描边(Outline)材质"))
	TObjectPtr<UMaterialInterface> OutlineMaterial;
	
	static const UWuWaMaterialSettings* GetWuWaMaterialSettings(UMaterialInterface* Material);
};